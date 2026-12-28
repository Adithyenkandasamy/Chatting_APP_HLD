import base64
import uuid
from datetime import datetime, timezone

from fastapi import status
from redis.asyncio import Redis
from sqlalchemy import and_, desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.modules.auth.models import User
from app.modules.direct_chats.models import DirectChat, Message
from app.modules.direct_chats.schemas import (
    DirectChatListResponse,
    DirectChatResponse,
    MessageListResponse,
    MessageResponse,
    SendMessageRequest,
)
from app.modules.users.schemas import PublicUserResponse


def _normalize_pair(a: uuid.UUID, b: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID]:
    return (a, b) if a.int < b.int else (b, a)


def _encode_cursor(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return base64.urlsafe_b64encode(dt.isoformat().encode("utf-8")).decode("ascii")


def _decode_cursor(cursor: str) -> datetime:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode("utf-8")
        dt = datetime.fromisoformat(raw)
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
    except Exception as exc:
        raise AppError(status.HTTP_400_BAD_REQUEST, "INVALID_CURSOR", "Invalid pagination cursor.") from exc


def _other_user_id(chat: DirectChat, user_id: uuid.UUID) -> uuid.UUID:
    return chat.user2_id if chat.user1_id == user_id else chat.user1_id


def _last_read_id(chat: DirectChat, user_id: uuid.UUID) -> uuid.UUID | None:
    return chat.user1_last_read_id if chat.user1_id == user_id else chat.user2_last_read_id


async def _get_chat_for_participant(
    db: AsyncSession, chat_id: uuid.UUID, user_id: uuid.UUID
) -> DirectChat:
    result = await db.execute(select(DirectChat).where(DirectChat.id == chat_id))
    chat = result.scalar_one_or_none()
    if chat is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Direct chat not found.")
    if user_id not in (chat.user1_id, chat.user2_id):
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "You are not a participant of this chat.",
        )
    return chat


async def _build_chat_response(
    db: AsyncSession, redis: Redis, chat: DirectChat, current_user_id: uuid.UUID
) -> DirectChatResponse:
    other_id = _other_user_id(chat, current_user_id)
    other_result = await db.execute(select(User).where(User.id == other_id))
    other_user = other_result.scalar_one()

    last_msg: MessageResponse | None = None
    if chat.last_message_id is not None:
        msg_res = await db.execute(select(Message).where(Message.id == chat.last_message_id))
        msg = msg_res.scalar_one_or_none()
        if msg is not None:
            last_msg = MessageResponse.model_validate(msg)

    raw_unread = await redis.get(f"unread:{current_user_id}:{chat.id}")
    unread_count = int(raw_unread) if raw_unread is not None else 0

    return DirectChatResponse(
        id=chat.id,
        participant=PublicUserResponse.model_validate(other_user),
        last_message=last_msg,
        last_message_at=chat.last_message_at,
        last_read_message_id=_last_read_id(chat, current_user_id),
        unread_count=unread_count,
        created_at=chat.created_at,
    )


async def create_or_get_chat(
    db: AsyncSession, redis: Redis, current_user_id: uuid.UUID, recipient_id: uuid.UUID
) -> DirectChatResponse:
    if recipient_id == current_user_id:
        raise AppError(
            status.HTTP_400_BAD_REQUEST,
            "INVALID_RECIPIENT",
            "You cannot start a direct chat with yourself.",
        )

    recipient_res = await db.execute(select(User).where(User.id == recipient_id))
    if recipient_res.scalar_one_or_none() is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Recipient user not found.")
    
    u1, u2 = _normalize_pair(current_user_id, recipient_id)
    result = await db.execute(
        select(DirectChat).where(DirectChat.user1_id == u1, DirectChat.user2_id == u2)
    )
    chat = result.scalar_one_or_none()

    if chat is None:
        chat = DirectChat(user1_id=u1, user2_id=u2)
        db.add(chat)
        await db.commit()
        await db.refresh(chat)
    else:
        # Unhide if the caller previously hid this chat.
        changed = False
        if chat.user1_id == current_user_id and chat.user1_hidden_at is not None:
            chat.user1_hidden_at = None
            changed = True
        elif chat.user2_id == current_user_id and chat.user2_hidden_at is not None:
            chat.user2_hidden_at = None
            changed = True
        if changed:
            await db.commit()
            await db.refresh(chat)

    return await _build_chat_response(db, redis, chat, current_user_id)


async def list_chats(
    db: AsyncSession,
    redis: Redis,
    current_user_id: uuid.UUID,
    cursor: str | None,
    limit: int,
) -> DirectChatListResponse:
    stmt = select(DirectChat).where(
        or_(
            and_(DirectChat.user1_id == current_user_id, DirectChat.user1_hidden_at.is_(None)),
            and_(DirectChat.user2_id == current_user_id, DirectChat.user2_hidden_at.is_(None)),
        )
    )
    if cursor is not None:
        cursor_dt = _decode_cursor(cursor)
        stmt = stmt.where(
            or_(
                DirectChat.last_message_at < cursor_dt,
                and_(DirectChat.last_message_at.is_(None), DirectChat.created_at < cursor_dt),
            )
        )

    stmt = stmt.order_by(desc(DirectChat.last_message_at), desc(DirectChat.created_at)).limit(limit + 1)
    result = await db.execute(stmt)
    chats = list(result.scalars().all())

    has_more = len(chats) > limit
    page = chats[:limit]
    items = [await _build_chat_response(db, redis, c, current_user_id) for c in page]

    next_cursor: str | None = None
    if has_more and page:
        last_item = page[-1]
        next_cursor = _encode_cursor(last_item.last_message_at or last_item.created_at)

    return DirectChatListResponse(items=items, next_cursor=next_cursor)


async def get_chat(
    db: AsyncSession, redis: Redis, chat_id: uuid.UUID, current_user_id: uuid.UUID
) -> DirectChatResponse:
    chat = await _get_chat_for_participant(db, chat_id, current_user_id)
    return await _build_chat_response(db, redis, chat, current_user_id)


async def list_messages(
    db: AsyncSession,
    chat_id: uuid.UUID,
    current_user_id: uuid.UUID,
    cursor: str | None,
    limit: int,
) -> MessageListResponse:
    await _get_chat_for_participant(db, chat_id, current_user_id)

    stmt = select(Message).where(Message.chat_type == "direct", Message.chat_id == chat_id)
    if cursor is not None:
        stmt = stmt.where(Message.created_at < _decode_cursor(cursor))

    stmt = stmt.order_by(desc(Message.created_at)).limit(limit + 1)
    result = await db.execute(stmt)
    rows = list(result.scalars().all())

    has_more = len(rows) > limit
    page = rows[:limit]
    next_cursor = _encode_cursor(page[-1].created_at) if has_more and page else None

    return MessageListResponse(
        items=[MessageResponse.model_validate(m) for m in page],
        next_cursor=next_cursor,
    )


async def send_message(
    db: AsyncSession,
    redis: Redis,
    chat_id: uuid.UUID,
    current_user_id: uuid.UUID,
    payload: SendMessageRequest,
) -> MessageResponse:
    chat = await _get_chat_for_participant(db, chat_id, current_user_id)

    # Idempotency: return existing message if client retries with same client_message_id.
    existing_res = await db.execute(
        select(Message).where(
            Message.sender_id == current_user_id,
            Message.client_message_id == payload.client_message_id,
        )
    )
    existing = existing_res.scalar_one_or_none()
    if existing is not None:
        return MessageResponse.model_validate(existing)

    now = datetime.now(timezone.utc)
    msg = Message(
        chat_type="direct",
        chat_id=chat.id,
        sender_id=current_user_id,
        client_message_id=payload.client_message_id,
        type=payload.type,
        content=payload.content,
        reply_to_id=payload.reply_to_id,
        status="sent",
        created_at=now,
    )
    db.add(msg)
    await db.flush()

    chat.last_message_id = msg.id
    chat.last_message_at = now
    chat.user1_hidden_at = None
    chat.user2_hidden_at = None

    await db.commit()
    await db.refresh(msg)

    recipient_id = _other_user_id(chat, current_user_id)
    await redis.incr(f"unread:{recipient_id}:{chat.id}")

    return MessageResponse.model_validate(msg)


async def edit_message(
    db: AsyncSession,
    chat_id: uuid.UUID,
    msg_id: uuid.UUID,
    current_user_id: uuid.UUID,
    content: str,
) -> MessageResponse:
    await _get_chat_for_participant(db, chat_id, current_user_id)

    result = await db.execute(
        select(Message).where(
            Message.id == msg_id,
            Message.chat_type == "direct",
            Message.chat_id == chat_id,
        )
    )
    msg = result.scalar_one_or_none()
    if msg is None or msg.deleted_at is not None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Message not found.")
    if msg.sender_id != current_user_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "You can only edit your own messages.",
        )

    msg.content = content
    msg.edited_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(msg)
    return MessageResponse.model_validate(msg)


async def delete_message(
    db: AsyncSession,
    chat_id: uuid.UUID,
    msg_id: uuid.UUID,
    current_user_id: uuid.UUID,
) -> None:
    await _get_chat_for_participant(db, chat_id, current_user_id)

    result = await db.execute(
        select(Message).where(
            Message.id == msg_id,
            Message.chat_type == "direct",
            Message.chat_id == chat_id,
        )
    )
    msg = result.scalar_one_or_none()
    if msg is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Message not found.")
    if msg.sender_id != current_user_id:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "You can only delete your own messages.",
        )

    msg.content = ""
    msg.deleted_at = datetime.now(timezone.utc)
    await db.commit()


async def mark_read(
    db: AsyncSession,
    redis: Redis,
    chat_id: uuid.UUID,
    current_user_id: uuid.UUID,
    last_read_message_id: uuid.UUID,
) -> None:
    chat = await _get_chat_for_participant(db, chat_id, current_user_id)

    msg_res = await db.execute(
        select(Message).where(
            Message.id == last_read_message_id,
            Message.chat_type == "direct",
            Message.chat_id == chat_id,
        )
    )
    msg = msg_res.scalar_one_or_none()
    if msg is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Message not found in this chat.")

    if chat.user1_id == current_user_id:
        chat.user1_last_read_id = last_read_message_id
    else:
        chat.user2_last_read_id = last_read_message_id

    if msg.sender_id != current_user_id:
        msg.status = "read"

    await db.commit()
    await redis.set(f"unread:{current_user_id}:{chat.id}", 0)


async def hide_chat(
    db: AsyncSession, chat_id: uuid.UUID, current_user_id: uuid.UUID
) -> None:
    chat = await _get_chat_for_participant(db, chat_id, current_user_id)
    now = datetime.now(timezone.utc)
    if chat.user1_id == current_user_id:
        chat.user1_hidden_at = now
    else:
        chat.user2_hidden_at = now
    await db.commit()
