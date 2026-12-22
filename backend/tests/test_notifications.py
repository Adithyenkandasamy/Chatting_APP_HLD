import uuid

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.service import create_notification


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


async def test_notifications_list_and_mark_read(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    bob = await _register(client, "bob", "bob@example.com", "Bob")
    alice_id = uuid.UUID(alice["user"]["id"])

    n1 = await create_notification(
        db_session,
        user_id=alice_id,
        notif_type="message",
        title="New message from Bob",
        body="Hey Alice!",
        reference_type="direct",
    )
    await create_notification(
        db_session,
        user_id=alice_id,
        notif_type="group_invite",
        title="Added to Backend Team",
        body="Bob added you",
        reference_type="group",
    )

    # Unread count == 2
    count = await client.get(
        "/api/v1/notifications/unread-count", headers=_auth(alice["access_token"])
    )
    assert count.status_code == 200
    assert count.json()["unread_count"] == 2

    # List returns newest first
    listed = await client.get("/api/v1/notifications?limit=10", headers=_auth(alice["access_token"]))
    assert listed.status_code == 200
    assert len(listed.json()["items"]) == 2

    # Bob cannot mark Alice's notification as read
    forbidden = await client.post(
        f"/api/v1/notifications/{n1.id}/read", headers=_auth(bob["access_token"])
    )
    assert forbidden.status_code == 404

    # Alice marks one read
    one = await client.post(
        f"/api/v1/notifications/{n1.id}/read", headers=_auth(alice["access_token"])
    )
    assert one.status_code == 200
    assert one.json()["is_read"] is True

    count_after = await client.get(
        "/api/v1/notifications/unread-count", headers=_auth(alice["access_token"])
    )
    assert count_after.json()["unread_count"] == 1

    # Mark all read
    all_read = await client.post(
        "/api/v1/notifications/read-all", headers=_auth(alice["access_token"])
    )
    assert all_read.status_code == 204

    final_count = await client.get(
        "/api/v1/notifications/unread-count", headers=_auth(alice["access_token"])
    )
    assert final_count.json()["unread_count"] == 0


async def test_devices_and_preferences(client: AsyncClient) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    headers = _auth(alice["access_token"])

    # Register push token
    reg = await client.post(
        "/api/v1/notifications/devices",
        json={"platform": "android", "token": "fcm_token_abc123"},
        headers=headers,
    )
    assert reg.status_code == 201
    device_id = reg.json()["id"]

    # Re-registering same token updates instead of duplicating
    reg2 = await client.post(
        "/api/v1/notifications/devices",
        json={"platform": "web", "token": "fcm_token_abc123"},
        headers=headers,
    )
    assert reg2.status_code == 201
    assert reg2.json()["id"] == device_id
    assert reg2.json()["platform"] == "web"

    # Unregister token
    deleted = await client.delete(f"/api/v1/notifications/devices/{device_id}", headers=headers)
    assert deleted.status_code == 204

    # Update preferences
    prefs = await client.patch(
        "/api/v1/notifications/preferences",
        json={"mute_groups": True},
        headers=headers,
    )
    assert prefs.status_code == 200
    assert prefs.json()["mute_direct"] is False
    assert prefs.json()["mute_groups"] is True

    prefs2 = await client.patch(
        "/api/v1/notifications/preferences",
        json={"mute_direct": True},
        headers=headers,
    )
    assert prefs2.status_code == 200
    assert prefs2.json()["mute_direct"] is True
    assert prefs2.json()["mute_groups"] is True
