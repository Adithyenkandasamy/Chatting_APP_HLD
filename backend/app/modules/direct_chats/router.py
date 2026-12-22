import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.redis import get_redis
from app.modules.auth.deps import get_current_user
from app.modules.auth.models import User
from app.modules.direct_chats import service
from app.modules.direct_chats.schemas import (
    CreateDirectChatRequest,
    DirectChatListResponse,
    DirectChatResponse,
    EditMessageRequest,
    MarkReadRequest,
    MessageListResponse,
    MessageResponse,
    SendMessageRequest,
)

router = APIRouter(prefix="/chats/direct", tags=["direct-chats"])


@router.get("", response_model=DirectChatListResponse)
async def list_direct_chats(
    cursor: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> DirectChatListResponse:
    return await service.list_chats(db, redis, current_user.id, cursor, limit)


@router.post("", response_model=DirectChatResponse, status_code=status.HTTP_201_CREATED)
async def create_direct_chat(
    payload: CreateDirectChatRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> DirectChatResponse:
    return await service.create_or_get_chat(db, redis, current_user.id, payload.recipient_id)


@router.get("/{chat_id}", response_model=DirectChatResponse)
async def get_direct_chat(
    chat_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> DirectChatResponse:
    return await service.get_chat(db, redis, chat_id, current_user.id)


@router.delete("/{chat_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_direct_chat(
    chat_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.hide_chat(db, chat_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{chat_id}/messages", response_model=MessageListResponse)
async def list_messages(
    chat_id: uuid.UUID,
    cursor: str | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MessageListResponse:
    return await service.list_messages(db, chat_id, current_user.id, cursor, limit)


@router.post("/{chat_id}/messages", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
async def send_message(
    chat_id: uuid.UUID,
    payload: SendMessageRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> MessageResponse:
    return await service.send_message(db, redis, chat_id, current_user.id, payload)


@router.patch("/{chat_id}/messages/{msg_id}", response_model=MessageResponse)
async def edit_message(
    chat_id: uuid.UUID,
    msg_id: uuid.UUID,
    payload: EditMessageRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MessageResponse:
    return await service.edit_message(db, chat_id, msg_id, current_user.id, payload.content)


@router.delete("/{chat_id}/messages/{msg_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_message(
    chat_id: uuid.UUID,
    msg_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.delete_message(db, chat_id, msg_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{chat_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(
    chat_id: uuid.UUID,
    payload: MarkReadRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.mark_read(db, redis, chat_id, current_user.id, payload.last_read_message_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
