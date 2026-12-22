import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.redis import get_redis
from app.modules.auth.deps import get_current_user
from app.modules.auth.models import User
from app.modules.direct_chats.schemas import (
    EditMessageRequest,
    MarkReadRequest,
    MessageListResponse,
    MessageResponse,
    SendMessageRequest,
)
from app.modules.groups import service
from app.modules.groups.schemas import (
    AddMembersRequest,
    CreateGroupRequest,
    GroupDetailResponse,
    GroupListResponse,
    UpdateGroupRequest,
    UpdateMemberRoleRequest,
)

router = APIRouter(prefix="/chats/groups", tags=["groups"])


@router.get("", response_model=GroupListResponse)
async def list_groups(
    cursor: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> GroupListResponse:
    return await service.list_groups(db, redis, current_user.id, cursor, limit)


@router.post("", response_model=GroupDetailResponse, status_code=status.HTTP_201_CREATED)
async def create_group(
    payload: CreateGroupRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> GroupDetailResponse:
    return await service.create_group(db, redis, current_user.id, payload)


@router.get("/{group_id}", response_model=GroupDetailResponse)
async def get_group(
    group_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> GroupDetailResponse:
    return await service.get_group(db, redis, group_id, current_user.id)


@router.patch("/{group_id}", response_model=GroupDetailResponse)
async def update_group(
    group_id: uuid.UUID,
    payload: UpdateGroupRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> GroupDetailResponse:
    return await service.update_group(db, redis, group_id, current_user.id, payload)


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def leave_group(
    group_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.leave_or_delete_group(db, redis, group_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{group_id}/members", response_model=GroupDetailResponse)
async def add_members(
    group_id: uuid.UUID,
    payload: AddMembersRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> GroupDetailResponse:
    return await service.add_members(db, redis, group_id, current_user.id, payload.member_ids)


@router.delete("/{group_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.remove_member(db, redis, group_id, user_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{group_id}/members/{user_id}", response_model=GroupDetailResponse)
async def update_member_role(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: UpdateMemberRoleRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> GroupDetailResponse:
    return await service.update_member_role(db, redis, group_id, user_id, current_user.id, payload.role)


@router.get("/{group_id}/messages", response_model=MessageListResponse)
async def list_messages(
    group_id: uuid.UUID,
    cursor: str | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MessageListResponse:
    return await service.list_messages(db, group_id, current_user.id, cursor, limit)


@router.post("/{group_id}/messages", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
async def send_message(
    group_id: uuid.UUID,
    payload: SendMessageRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> MessageResponse:
    return await service.send_message(db, redis, group_id, current_user.id, payload)


@router.patch("/{group_id}/messages/{msg_id}", response_model=MessageResponse)
async def edit_message(
    group_id: uuid.UUID,
    msg_id: uuid.UUID,
    payload: EditMessageRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MessageResponse:
    return await service.edit_message(db, group_id, msg_id, current_user.id, payload.content)


@router.delete("/{group_id}/messages/{msg_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_message(
    group_id: uuid.UUID,
    msg_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.delete_message(db, group_id, msg_id, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{group_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(
    group_id: uuid.UUID,
    payload: MarkReadRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> Response:
    await service.mark_read(db, redis, group_id, current_user.id, payload.last_read_message_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
