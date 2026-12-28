import asyncio
import json
import logging
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket
from redis.asyncio import Redis
from redis.asyncio.client import PubSub

PRESENCE_TTL_SECONDS = 60
CHANNEL_PREFIX = "ws:user:"
# Always subscribed, so the listener keeps running when no users are connected.
KEEPALIVE_CHANNEL = "ws:keepalive"

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Tracks this server's WebSockets and routes events across servers via Redis Pub/Sub."""

    def __init__(self) -> None:
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)
        self._redis: Redis | None = None
        self._pubsub: PubSub | None = None
        self._listener: asyncio.Task | None = None
        self._lock = asyncio.Lock()

    async def connect(self, user_id: uuid.UUID, websocket: WebSocket, redis: Redis) -> None:
        await websocket.accept()
        async with self._lock:
            if self._pubsub is None:
                self._redis = redis
                self._pubsub = redis.pubsub()
                await self._pubsub.subscribe(KEEPALIVE_CHANNEL)
                self._listener = asyncio.create_task(self._listen())
            if user_id not in self._connections:
                await self._pubsub.subscribe(f"{CHANNEL_PREFIX}{user_id}")
            self._connections[user_id].add(websocket)
        await self.refresh_presence(user_id, redis)

    async def disconnect(self, user_id: uuid.UUID, websocket: WebSocket, redis: Redis) -> bool:
        """Remove a socket. Returns True if the user has no connection on any server."""
        async with self._lock:
            sockets = self._connections.get(user_id)
            if sockets is None:
                return False
            sockets.discard(websocket)
            if sockets:
                return False
            del self._connections[user_id]

            channel = f"{CHANNEL_PREFIX}{user_id}"
            # Counted before unsubscribing, so 1 means only this server.
            [(_, servers)] = await redis.pubsub_numsub(channel)
            if self._pubsub is not None:
                await self._pubsub.unsubscribe(channel)

        if servers > 1:
            return False

        now_ts = int(datetime.now(timezone.utc).timestamp())
        await redis.delete(f"online:{user_id}")
        await redis.set(f"presence:last_seen:{user_id}", str(now_ts), ex=86400)
        return True

    async def refresh_presence(self, user_id: uuid.UUID, redis: Redis) -> None:
        await redis.set(f"online:{user_id}", "ws", ex=PRESENCE_TTL_SECONDS)

    async def send_to_user(self, user_id: uuid.UUID, payload: dict[str, Any]) -> bool:
        """Publish to the user's channel. Returns True if any server is holding them."""
        if self._redis is None:
            return False
        receivers = await self._redis.publish(f"{CHANNEL_PREFIX}{user_id}", json.dumps(payload))
        return receivers > 0

    async def broadcast_to_users(
        self,
        user_ids: list[uuid.UUID],
        payload: dict[str, Any],
        exclude_user_id: uuid.UUID | None = None,
    ) -> list[uuid.UUID]:
        """Deliver to online users and return list of offline user IDs."""
        offline: list[uuid.UUID] = []
        for uid in user_ids:
            if uid == exclude_user_id:
                continue
            if not await self.send_to_user(uid, payload):
                offline.append(uid)
        return offline

    async def close(self) -> None:
        """Stop the listener. Called on app shutdown."""
        if self._listener is not None:
            self._listener.cancel()
            try:
                await self._listener
            except asyncio.CancelledError:
                pass
        if self._pubsub is not None:
            await self._pubsub.aclose()
        self._connections.clear()
        self._redis = self._pubsub = self._listener = None
        self._lock = asyncio.Lock()

    async def _listen(self) -> None:
        while True:
            try:
                async for message in self._pubsub.listen():
                    if message["type"] != "message":
                        continue
                    channel = message["channel"]
                    if channel.startswith(CHANNEL_PREFIX):
                        user_id = uuid.UUID(channel.removeprefix(CHANNEL_PREFIX))
                        await self._deliver_local(user_id, message["data"])
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Pub/Sub listener failed, retrying")
            await asyncio.sleep(1)

    async def _deliver_local(self, user_id: uuid.UUID, data: str) -> None:
        for ws in list(self._connections.get(user_id, ())):
            try:
                await ws.send_text(data)
            except Exception:
                # The endpoint's disconnect() removes the dead socket.
                logger.warning("Failed to send to a socket of user %s", user_id)


manager = ConnectionManager()
