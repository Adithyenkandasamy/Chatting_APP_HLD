import uuid
from datetime import datetime, timezone

import fakeredis.aioredis
from httpx import AsyncClient


async def _register(
    client: AsyncClient,
    username: str = "alice",
    email: str = "alice@example.com",
    password: str = "strongpass123",
    display_name: str = "Alice",
) -> dict:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "username": username,
            "email": email,
            "password": password,
            "display_name": display_name,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def test_health(client: AsyncClient) -> None:
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


async def test_register_login_and_me(client: AsyncClient) -> None:
    data = await _register(client)
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "alice"
    assert "password_hash" not in data["user"]

    # Duplicate register fails with 409
    dup = await client.post(
        "/api/v1/auth/register",
        json={
            "username": "alice",
            "email": "alice@example.com",
            "password": "strongpass123",
            "display_name": "Alice",
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "USER_EXISTS"

    # Bad password returns 401
    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401
    assert bad_login.json()["error"]["code"] == "INVALID_CREDENTIALS"

    # Valid login works
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "strongpass123"},
    )
    assert login.status_code == 200
    access_token = login.json()["access_token"]

    # /auth/me requires bearer token
    unauth = await client.get("/api/v1/auth/me")
    assert unauth.status_code == 401

    me = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"


async def test_refresh_rotation_and_logout(client: AsyncClient) -> None:
    data = await _register(client)
    old_refresh = data["refresh_token"]

    # Rotate refresh token
    rotated = await client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert rotated.status_code == 200
    new_access = rotated.json()["access_token"]
    new_refresh = rotated.json()["refresh_token"]
    assert new_refresh != old_refresh

    # Old refresh token is now revoked
    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert reuse.status_code == 401
    assert reuse.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"

    # Logout revokes current refresh token
    logout = await client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": new_refresh},
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert logout.status_code == 204

    after_logout = await client.post("/api/v1/auth/refresh", json={"refresh_token": new_refresh})
    assert after_logout.status_code == 401


async def test_users_update_search_and_presence(
    client: AsyncClient,
    fake_redis: fakeredis.aioredis.FakeRedis,
) -> None:
    alice = await _register(client, "alice", "alice@example.com", display_name="Alice")
    bob = await _register(client, "bob", "bob@example.com", display_name="Bob Builder")
    headers = {"Authorization": f"Bearer {alice['access_token']}"}
    bob_id = bob["user"]["id"]

    # Cache a profile key then update profile -> key should be invalidated
    await fake_redis.set(f"user:profile:{alice['user']['id']}", '{"display_name":"Old"}')
    patched = await client.patch(
        "/api/v1/users/me",
        json={"display_name": "Alice W", "bio": "Building chat app"},
        headers=headers,
    )
    assert patched.status_code == 200
    assert patched.json()["display_name"] == "Alice W"
    assert patched.json()["bio"] == "Building chat app"
    assert await fake_redis.exists(f"user:profile:{alice['user']['id']}") == 0

    # Search excludes self and finds bob
    search = await client.get("/api/v1/users/search?q=bob", headers=headers)
    assert search.status_code == 200
    results = search.json()
    assert len(results) == 1
    assert results[0]["username"] == "bob"

    # Presence: offline initially
    offline = await client.get(f"/api/v1/users/{bob_id}/presence", headers=headers)
    assert offline.status_code == 200
    assert offline.json()["status"] == "offline"

    # Presence: online when Redis key exists
    await fake_redis.set(f"online:{bob_id}", "ws-1", ex=60)
    online = await client.get(f"/api/v1/users/{bob_id}/presence", headers=headers)
    assert online.status_code == 200
    assert online.json()["status"] == "online"
    assert online.json()["last_seen"] is None

    # Presence: offline with cached last_seen
    await fake_redis.delete(f"online:{bob_id}")
    ts = int(datetime(2026, 12, 22, 10, 0, tzinfo=timezone.utc).timestamp())
    await fake_redis.set(f"presence:last_seen:{bob_id}", str(ts))
    last_seen = await client.get(f"/api/v1/users/{bob_id}/presence", headers=headers)
    assert last_seen.status_code == 200
    assert last_seen.json()["status"] == "offline"
    assert last_seen.json()["last_seen"].startswith("2026-12-22T10:00:00")

    # Unknown user returns 404
    missing = await client.get(f"/api/v1/users/{uuid.uuid4()}/presence", headers=headers)
    assert missing.status_code == 404
