import uuid
from datetime import datetime, timezone
from typing import Any

import jwt
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.redis import get_redis
from app.core.security import decode_access_token
from app.modules.auth.models import User
from app.modules.direct_chats import service as direct_service
from app.modules.direct_chats.models import DirectChat
from app.modules.direct_chats.schemas import SendMessageRequest
from app.modules.groups import service as group_service
from app.modules.groups.models import GroupMember
from app.modules.notifications.service import create_notification
from app.ws.manager import manager

router = APIRouter(tags=["websocket"])


async def _get_recipients(
    db: AsyncSession, chat_type: str, chat_id: uuid.UUID, sender_id: uuid.UUID
) -> list[uuid.UUID]:
    if chat_type == "direct":
        res = await db.execute(select(DirectChat).where(DirectChat.id == chat_id))
        chat = res.scalar_one_or_none()
        if chat is None or sender_id not in (chat.user1_id, chat.user2_id):
            return []
        other = chat.user2_id if chat.user1_id == sender_id else chat.user1_id
        return [other]

    if chat_type == "group":
        res = await db.execute(
            select(GroupMember.user_id).where(
                GroupMember.group_id == chat_id,
                GroupMember.user_id != sender_id,
            )
        )
        return list(res.scalars().all())

    return []


async def _send_error(websocket: WebSocket, code: str, message: str) -> None:
    await websocket.send_json({"event": "error", "data": {"code": code, "message": message}})


async def _handle_message_send(
    websocket: WebSocket,
    user: User,
    data: dict[str, Any],
    db: AsyncSession,
    redis: Redis,
) -> None:
    chat_type = data.get("chat_type")
    chat_id = uuid.UUID(str(data["chat_id"]))
    req = SendMessageRequest(
        client_message_id=uuid.UUID(str(data["client_message_id"])),
        content=str(data["content"]),
        type=data.get("type", "text"),
        reply_to_id=uuid.UUID(str(data["reply_to_id"])) if data.get("reply_to_id") else None,
    )

    if chat_type == "direct":
        saved = await direct_service.send_message(db, redis, chat_id, user.id, req)
    elif chat_type == "group":
        saved = await group_service.send_message(db, redis, chat_id, user.id, req)
    else:
        await _send_error(websocket, "INVALID_CHAT_TYPE", "chat_type must be 'direct' or 'group'.")
        return

    msg_json = saved.model_dump(mode="json")

    await websocket.send_json(
        {
            "event": "message.ack",
            "data": {
                "client_message_id": str(saved.client_message_id),
                "message_id": str(saved.id),
                "status": saved.status,
                "created_at": msg_json["created_at"],
            },
        }
    )

    recipients = await _get_recipients(db, chat_type, chat_id, user.id)
    offline_users = await manager.broadcast_to_users(
        recipients,
        {"event": "message.new", "data": msg_json},
        exclude_user_id=user.id,
    )

    for offline_uid in offline_users:
        await create_notification(
            db,
            user_id=offline_uid,
            notif_type="message",
            title=f"New message from {user.display_name}",
            body=saved.content[:140],
            reference_type=chat_type,
            reference_id=chat_id,
        )


async def _handle_typing(
    user: User, event: str, data: dict[str, Any], db: AsyncSession
) -> None:
    chat_type = data.get("chat_type")
    chat_id = uuid.UUID(str(data["chat_id"]))
    recipients = await _get_recipients(db, chat_type, chat_id, user.id)
    await manager.broadcast_to_users(
        recipients,
        {
            "event": "typing.update",
            "data": {
                "chat_type": chat_type,
                "chat_id": str(chat_id),
                "user_id": str(user.id),
                "is_typing": event == "typing.start",
            },
        },
        exclude_user_id=user.id,
    )


async def _handle_receipt(
    user: User,
    event: str,
    data: dict[str, Any],
    db: AsyncSession,
    redis: Redis,
) -> None:
    chat_type = data.get("chat_type")
    chat_id = uuid.UUID(str(data["chat_id"]))
    receipt_status = "read" if event == "message.read" else "delivered"
    message_id_raw = (
        data.get("last_read_message_id") if event == "message.read" else data.get("message_id")
    )
    message_id = uuid.UUID(str(message_id_raw))

    if event == "message.read":
        if chat_type == "direct":
            await direct_service.mark_read(db, redis, chat_id, user.id, message_id)
        elif chat_type == "group":
            await group_service.mark_read(db, redis, chat_id, user.id, message_id)

    recipients = await _get_recipients(db, chat_type, chat_id, user.id)
    await manager.broadcast_to_users(
        recipients,
        {
            "event": "message.receipt",
            "data": {
                "chat_type": chat_type,
                "chat_id": str(chat_id),
                "message_id": str(message_id),
                "user_id": str(user.id),
                "status": receipt_status,
            },
        },
        exclude_user_id=user.id,
    )


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> None:
    if not token:
        await websocket.close(code=4401, reason="Missing token")
        return

    try:
        user_id = decode_access_token(token)
    except (jwt.InvalidTokenError, ValueError):
        await websocket.close(code=4401, reason="Invalid or expired token")
        return

    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if user is None:
        await websocket.close(code=4401, reason="User not found")
        return

    # End the read transaction so an idle socket doesn't hold a pooled DB connection.
    await db.commit()

    await manager.connect(user.id, websocket, redis)

    try:
        while True:
            frame = await websocket.receive_json()
            event = frame.get("event")
            data = frame.get("data") or {}

            try:
                if event == "ping":
                    await manager.refresh_presence(user.id, redis)
                    await websocket.send_json({"event": "pong"})
                elif event == "message.send":
                    await _handle_message_send(websocket, user, data, db, redis)
                elif event in ("typing.start", "typing.stop"):
                    await _handle_typing(user, event, data, db)
                elif event in ("message.delivered", "message.read"):
                    await _handle_receipt(user, event, data, db, redis)
                else:
                    await _send_error(websocket, "UNKNOWN_EVENT", f"Unsupported event: {event}")
            except AppError as exc:
                await _send_error(websocket, exc.code, exc.message)
            except (KeyError, ValueError) as exc:
                await _send_error(websocket, "INVALID_PAYLOAD", f"Malformed event payload: {exc}")
            finally:
                # Release the DB connection before waiting for the next frame.
                await db.commit()
    except WebSocketDisconnect:
        pass
    finally:
        went_offline = await manager.disconnect(user.id, websocket, redis)
        if went_offline:
            user.last_seen_at = datetime.now(timezone.utc)
            await db.commit()
