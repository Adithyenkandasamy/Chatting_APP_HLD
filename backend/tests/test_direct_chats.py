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


async def test_create_list_and_authorization(client: AsyncClient) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    bob = await _register(client, "bob", "bob@example.com", "Bob")
    charlie = await _register(client, "charlie", "charlie@example.com", "Charlie")

    # Alice starts chat with Bob
    c1 = await client.post(
        "/api/v1/chats/direct",
        json={"recipient_id": bob["user"]["id"]},
        headers=_auth(alice["access_token"]),
    )
    assert c1.status_code == 201, c1.text
    chat_id = c1.json()["id"]
    assert c1.json()["participant"]["username"] == "bob"

    # Bob starts chat with Alice -> returns the exact same chat (idempotent)
    c2 = await client.post(
        "/api/v1/chats/direct",
        json={"recipient_id": alice["user"]["id"]},
        headers=_auth(bob["access_token"]),
    )
    assert c2.status_code == 201
    assert c2.json()["id"] == chat_id

    # Cannot chat with self
    self_chat = await client.post(
        "/api/v1/chats/direct",
        json={"recipient_id": alice["user"]["id"]},
        headers=_auth(alice["access_token"]),
    )
    assert self_chat.status_code == 400

    # Charlie cannot view or send to Alice & Bob's chat
    forbidden_get = await client.get(
        f"/api/v1/chats/direct/{chat_id}",
        headers=_auth(charlie["access_token"]),
    )
    assert forbidden_get.status_code == 403
    assert forbidden_get.json()["error"]["code"] == "FORBIDDEN"

    # List chats for Alice contains this chat
    listed = await client.get("/api/v1/chats/direct", headers=_auth(alice["access_token"]))
    assert listed.status_code == 200
    assert len(listed.json()["items"]) == 1
    assert listed.json()["items"][0]["id"] == chat_id


async def test_messages_idempotency_pagination_and_read(client: AsyncClient) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    bob = await _register(client, "bob", "bob@example.com", "Bob")

    chat = await client.post(
        "/api/v1/chats/direct",
        json={"recipient_id": bob["user"]["id"]},
        headers=_auth(alice["access_token"]),
    )
    chat_id = chat.json()["id"]

    # Send message with client_message_id
    cid1 = str(uuid.uuid4())
    m1 = await client.post(
        f"/api/v1/chats/direct/{chat_id}/messages",
        json={"client_message_id": cid1, "content": "Hello Bob!"},
        headers=_auth(alice["access_token"]),
    )
    assert m1.status_code == 201
    msg1_id = m1.json()["id"]

    # Retry with same client_message_id -> returns same message, no duplicate
    m1_retry = await client.post(
        f"/api/v1/chats/direct/{chat_id}/messages",
        json={"client_message_id": cid1, "content": "Hello Bob!"},
        headers=_auth(alice["access_token"]),
    )
    assert m1_retry.status_code == 201
    assert m1_retry.json()["id"] == msg1_id

    # Send second message
    m2 = await client.post(
        f"/api/v1/chats/direct/{chat_id}/messages",
        json={"client_message_id": str(uuid.uuid4()), "content": "How are you?"},
        headers=_auth(alice["access_token"]),
    )
    assert m2.status_code == 201
    msg2_id = m2.json()["id"]

    # Bob has unread_count == 2
    bob_chat = await client.get(
        f"/api/v1/chats/direct/{chat_id}",
        headers=_auth(bob["access_token"]),
    )
    assert bob_chat.status_code == 200
    assert bob_chat.json()["unread_count"] == 2

    # Cursor pagination with limit=1
    page1 = await client.get(
        f"/api/v1/chats/direct/{chat_id}/messages?limit=1",
        headers=_auth(bob["access_token"]),
    )
    assert page1.status_code == 200
    assert len(page1.json()["items"]) == 1
    assert page1.json()["items"][0]["id"] == msg2_id
    assert page1.json()["next_cursor"] is not None

    page2 = await client.get(
        f"/api/v1/chats/direct/{chat_id}/messages?limit=1&cursor={page1.json()['next_cursor']}",
        headers=_auth(bob["access_token"]),
    )
    assert page2.status_code == 200
    assert len(page2.json()["items"]) == 1
    assert page2.json()["items"][0]["id"] == msg1_id
    assert page2.json()["next_cursor"] is None

    # Bob marks msg2 as read -> unread_count resets to 0
    read = await client.post(
        f"/api/v1/chats/direct/{chat_id}/read",
        json={"last_read_message_id": msg2_id},
        headers=_auth(bob["access_token"]),
    )
    assert read.status_code == 204

    bob_chat_after = await client.get(
        f"/api/v1/chats/direct/{chat_id}",
        headers=_auth(bob["access_token"]),
    )
    assert bob_chat_after.json()["unread_count"] == 0
    assert bob_chat_after.json()["last_read_message_id"] == msg2_id
    assert bob_chat_after.json()["last_message"]["status"] == "read"


async def test_edit_delete_message_and_hide_chat(client: AsyncClient) -> None:
    alice = await _register(client, "alice", "alice@example.com", "Alice")
    bob = await _register(client, "bob", "bob@example.com", "Bob")

    chat_id = (
        await client.post(
            "/api/v1/chats/direct",
            json={"recipient_id": bob["user"]["id"]},
            headers=_auth(alice["access_token"]),
        )
    ).json()["id"]

    msg_id = (
        await client.post(
            f"/api/v1/chats/direct/{chat_id}/messages",
            json={"client_message_id": str(uuid.uuid4()), "content": "Typo"},
            headers=_auth(alice["access_token"]),
        )
    ).json()["id"]

    # Bob cannot edit Alice's message
    bad_edit = await client.patch(
        f"/api/v1/chats/direct/{chat_id}/messages/{msg_id}",
        json={"content": "Hacked"},
        headers=_auth(bob["access_token"]),
    )
    assert bad_edit.status_code == 403

    # Alice edits her message
    edited = await client.patch(
        f"/api/v1/chats/direct/{chat_id}/messages/{msg_id}",
        json={"content": "Fixed"},
        headers=_auth(alice["access_token"]),
    )
    assert edited.status_code == 200
    assert edited.json()["content"] == "Fixed"
    assert edited.json()["edited_at"] is not None

    # Alice soft-deletes her message
    deleted = await client.delete(
        f"/api/v1/chats/direct/{chat_id}/messages/{msg_id}",
        headers=_auth(alice["access_token"]),
    )
    assert deleted.status_code == 204

    # Alice hides the chat
    hide = await client.delete(
        f"/api/v1/chats/direct/{chat_id}",
        headers=_auth(alice["access_token"]),
    )
    assert hide.status_code == 204

    alice_list = await client.get("/api/v1/chats/direct", headers=_auth(alice["access_token"]))
    assert alice_list.json()["items"] == []

    # Bob sends a new message -> chat reappears in Alice's list
    await client.post(
        f"/api/v1/chats/direct/{chat_id}/messages",
        json={"client_message_id": str(uuid.uuid4()), "content": "Ping!"},
        headers=_auth(bob["access_token"]),
    )
    alice_list_after = await client.get("/api/v1/chats/direct", headers=_auth(alice["access_token"]))
    assert len(alice_list_after.json()["items"]) == 1
