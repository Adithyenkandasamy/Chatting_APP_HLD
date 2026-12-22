import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket
from redis.asyncio import Redis

PRESENCE_TTL_SECONDS = 60


class ConnectionManager:
    """Tracks active WebSocket connections per user (supports multiple tabs/devices)."""

    def __init__(self) -> None:
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: uuid.UUID, websocket: WebSocket, redis: Redis) -> None:
        await websocket.accept()
        self._connections[user_id].add(websocket)
        await self.refresh_presence(user_id, redis)

    async def disconnect(self, user_id: uuid.UUID, websocket: WebSocket, redis: Redis) -> bool:
        """Remove a socket. Returns True if this was the user's last active connection."""
        sockets = self._connections.get(user_id)
        if sockets is not None:
            sockets.discard(websocket)
            if not sockets:
                del self._connections[user_id]
                now_ts = int(datetime.now(timezone.utc).timestamp())
                await redis.delete(f"online:{user_id}")
                await redis.set(f"presence:last_seen:{user_id}", str(now_ts), ex=86400)
                return True
        return False

    async def refresh_presence(self, user_id: uuid.UUID, redis: Redis) -> None:
        await redis.set(f"online:{user_id}", "ws-local", ex=PRESENCE_TTL_SECONDS)

    def is_connected_locally(self, user_id: uuid.UUID) -> bool:
        return bool(self._connections.get(user_id))

    async def send_to_user(self, user_id: uuid.UUID, payload: dict[str, Any]) -> bool:
        """Send JSON payload to all active sockets of a user. Returns True if delivered."""
        sockets = list(self._connections.get(user_id, ()))
        if not sockets:
            return False

        delivered = False
        stale: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(payload)
                delivered = True
            except Exception:
                stale.append(ws)

        for ws in stale:
            current = self._connections.get(user_id)
            if current is not None:
                current.discard(ws)
                if not current:
                    del self._connections[user_id]

        return delivered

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
            sent = await self.send_to_user(uid, payload)
            if not sent:
                offline.append(uid)
        return offline


manager = ConnectionManager()
