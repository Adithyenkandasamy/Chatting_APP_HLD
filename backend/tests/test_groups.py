import uuid

from httpx import AsyncClient


async def _register(client: AsyncClient, username: str, email: str, display_name: str) -> dict:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "username": username,
            "email": email,
            "password": "strongpass123",
            "display_name": display_name,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def test_group_lifecycle_and_roles(client: AsyncClient) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    bob = await _register(client, "bob", "bob@example.com", "Bob")
    charlie = await _register(client, "charlie", "charlie@example.com", "Charlie")

    # Alice creates a group with Bob
    created = await client.post(
        "/api/v1/chats/groups",
        json={"name": "Backend Team", "description": "API chat", "member_ids": [bob["user"]["id"]]},
        headers=_auth(alice["access_token"]),
    )
    assert created.status_code == 201, created.text
    group_id = created.json()["id"]
    assert created.json()["member_count"] == 2
    roles = {m["username"]: m["role"] for m in created.json()["members"]}
    assert roles == {"alice": "admin", "bob": "member"}

    # Bob (member) cannot rename group or add members
    bad_rename = await client.patch(
        f"/api/v1/chats/groups/{group_id}",
        json={"name": "Hacked"},
        headers=_auth(bob["access_token"]),
    )
    assert bad_rename.status_code == 403
    assert bad_rename.json()["error"]["code"] == "ADMIN_REQUIRED"

    # Charlie (non-member) cannot view group
    non_member = await client.get(
        f"/api/v1/chats/groups/{group_id}",
        headers=_auth(charlie["access_token"]),
    )
    assert non_member.status_code == 403

    # Alice adds Charlie and promotes Bob to admin
    added = await client.post(
        f"/api/v1/chats/groups/{group_id}/members",
        json={"member_ids": [charlie["user"]["id"]]},
        headers=_auth(alice["access_token"]),
    )
    assert added.status_code == 200
    assert added.json()["member_count"] == 3

    promoted = await client.patch(
        f"/api/v1/chats/groups/{group_id}/members/{bob['user']['id']}",
        json={"role": "admin"},
        headers=_auth(alice["access_token"]),
    )
    assert promoted.status_code == 200
    roles = {m["username"]: m["role"] for m in promoted.json()["members"]}
    assert roles["bob"] == "admin"

    # Bob (now admin) can rename group and kick Charlie
    renamed = await client.patch(
        f"/api/v1/chats/groups/{group_id}",
        json={"name": "Core Backend"},
        headers=_auth(bob["access_token"]),
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Core Backend"

    kicked = await client.delete(
        f"/api/v1/chats/groups/{group_id}/members/{charlie['user']['id']}",
        headers=_auth(bob["access_token"]),
    )
    assert kicked.status_code == 204


async def test_group_messages_unread_and_leave(client: AsyncClient) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    bob = await _register(client, "bob", "bob@example.com", "Bob")

    group_id = (
        await client.post(
            "/api/v1/chats/groups",
            json={"name": "Friends", "member_ids": [bob["user"]["id"]]},
            headers=_auth(alice["access_token"]),
        )
    ).json()["id"]

    cid = str(uuid.uuid4())
    m1 = await client.post(
        f"/api/v1/chats/groups/{group_id}/messages",
        json={"client_message_id": cid, "content": "Hey group!"},
        headers=_auth(alice["access_token"]),
    )
    assert m1.status_code == 201
    msg_id = m1.json()["id"]

    # Idempotent retry returns same message
    m1_retry = await client.post(
        f"/api/v1/chats/groups/{group_id}/messages",
        json={"client_message_id": cid, "content": "Hey group!"},
        headers=_auth(alice["access_token"]),
    )
    assert m1_retry.json()["id"] == msg_id

    # Bob sees unread_count == 1
    bob_groups = await client.get("/api/v1/chats/groups", headers=_auth(bob["access_token"]))
    assert bob_groups.status_code == 200
    assert bob_groups.json()["items"][0]["unread_count"] == 1

    # Bob marks read -> unread_count == 0
    read = await client.post(
        f"/api/v1/chats/groups/{group_id}/read",
        json={"last_read_message_id": msg_id},
        headers=_auth(bob["access_token"]),
    )
    assert read.status_code == 204

    bob_detail = await client.get(
        f"/api/v1/chats/groups/{group_id}",
        headers=_auth(bob["access_token"]),
    )
    assert bob_detail.json()["unread_count"] == 0

    # Admin (Alice) can delete Bob's message
    bob_msg_id = (
        await client.post(
            f"/api/v1/chats/groups/{group_id}/messages",
            json={"client_message_id": str(uuid.uuid4()), "content": "Oops"},
            headers=_auth(bob["access_token"]),
        )
    ).json()["id"]

    admin_del = await client.delete(
        f"/api/v1/chats/groups/{group_id}/messages/{bob_msg_id}",
        headers=_auth(alice["access_token"]),
    )
    assert admin_del.status_code == 204

    # Bob leaves group -> Alice stays -> Alice leaves -> group deleted
    assert (
        await client.delete(f"/api/v1/chats/groups/{group_id}", headers=_auth(bob["access_token"]))
    ).status_code == 204
    assert (
        await client.delete(f"/api/v1/chats/groups/{group_id}", headers=_auth(alice["access_token"]))
    ).status_code == 204
    assert (
        await client.get(f"/api/v1/chats/groups/{group_id}", headers=_auth(alice["access_token"]))
    ).status_code == 404
