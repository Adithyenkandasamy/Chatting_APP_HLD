import asyncio
import uuid
from collections.abc import AsyncGenerator
from pathlib import Path

import fakeredis.aioredis
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.core.redis import get_redis
from app.main import app


def test_websocket_ping_presence_message_typing_and_read(tmp_path: Path) -> None:
    db_file = tmp_path / "test_ws.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}", future=True)
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    fake_redis = fakeredis.aioredis.FakeRedis(decode_responses=True)

    async def init_db() -> None:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    async def override_get_redis() -> fakeredis.aioredis.FakeRedis:
        return fake_redis

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = override_get_redis

    try:
        asyncio.run(init_db())
        with TestClient(app) as tc:
            # Register Alice & Bob via REST
            alice = tc.post(
                "/api/v1/auth/register",
                json={
                    "username": "alice",
                    "email": "alice@example.com",
                    "password": "strongpass123",
                    "display_name": "Alice",
                },
            ).json()
            bob = tc.post(
                "/api/v1/auth/register",
                json={
                    "username": "bob",
                    "email": "bob@example.com",
                    "password": "strongpass123",
                    "display_name": "Bob",
                },
            ).json()

            # Create direct chat
            chat_id = tc.post(
                "/api/v1/chats/direct",
                json={"recipient_id": bob["user"]["id"]},
                headers={"Authorization": f"Bearer {alice['access_token']}"},
            ).json()["id"]

            # Connect Alice & Bob over WebSocket
            with (
                tc.websocket_connect(f"/ws?token={alice['access_token']}") as ws_alice,
                tc.websocket_connect(f"/ws?token={bob['access_token']}") as ws_bob,
            ):
                # Ping / Pong + Redis presence check
                ws_alice.send_json({"event": "ping"})
                assert ws_alice.receive_json() == {"event": "pong"}

                presence = tc.get(
                    f"/api/v1/users/{bob['user']['id']}/presence",
                    headers={"Authorization": f"Bearer {alice['access_token']}"},
                )
                assert presence.status_code == 200
                assert presence.json()["status"] == "online"

                # Typing indicator
                ws_alice.send_json(
                    {
                        "event": "typing.start",
                        "data": {"chat_type": "direct", "chat_id": chat_id},
                    }
                )
                typing_event = ws_bob.receive_json()
                assert typing_event["event"] == "typing.update"
                assert typing_event["data"]["is_typing"] is True

                # Real-time message send -> ack to Alice, message.new to Bob
                cid = str(uuid.uuid4())
                ws_alice.send_json(
                    {
                        "event": "message.send",
                        "data": {
                            "client_message_id": cid,
                            "chat_type": "direct",
                            "chat_id": chat_id,
                            "content": "Hey Bob in real-time!",
                        },
                    }
                )
                ack = ws_alice.receive_json()
                assert ack["event"] == "message.ack"
                assert ack["data"]["client_message_id"] == cid
                msg_id = ack["data"]["message_id"]

                new_msg = ws_bob.receive_json()
                assert new_msg["event"] == "message.new"
                assert new_msg["data"]["id"] == msg_id
                assert new_msg["data"]["content"] == "Hey Bob in real-time!"

                # Read receipt -> Alice receives message.receipt
                ws_bob.send_json(
                    {
                        "event": "message.read",
                        "data": {
                            "chat_type": "direct",
                            "chat_id": chat_id,
                            "last_read_message_id": msg_id,
                        },
                    }
                )
                receipt = ws_alice.receive_json()
                assert receipt["event"] == "message.receipt"
                assert receipt["data"]["status"] == "read"
                assert receipt["data"]["message_id"] == msg_id

            # After disconnect, Bob is offline with last_seen set
            offline = tc.get(
                f"/api/v1/users/{bob['user']['id']}/presence",
                headers={"Authorization": f"Bearer {alice['access_token']}"},
            )
            assert offline.status_code == 200
            assert offline.json()["status"] == "offline"
            assert offline.json()["last_seen"] is not None
    finally:
        app.dependency_overrides.clear()
