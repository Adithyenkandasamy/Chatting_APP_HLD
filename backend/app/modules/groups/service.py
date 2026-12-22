import uuid
from datetime import datetime, timezone

from fastapi import status
from redis.asyncio import Redis
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.modules.auth.models import User
from app.modules.direct_chats.models import Message
from app.modules.direct_chats.schemas import (
    MessageListResponse,
    MessageResponse,
    SendMessageRequest,
)
from app.modules.direct_chats.service import _decode_cursor, _encode_cursor
from app.modules.groups.models import Group, GroupMember
from app.modules.groups.schemas import (
    CreateGroupRequest,
    GroupDetailResponse,
    GroupListResponse,
    GroupMemberResponse,
    GroupResponse,
    UpdateGroupRequest,
)


async def _get_group_and_member(
    db: AsyncSession, group_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Group, GroupMember]:
    group_res = await db.execute(select(Group).where(Group.id == group_id))
    group = group_res.scalar_one_or_none()
    if group is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Group not found.")

    mem_res = await db.execute(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )
    member = mem_res.scalar_one_or_none()
    if member is None:
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "You are not a member of this group.",
        )
    return group, member


def _require_admin(member: GroupMember) -> None:
    if member.role != "admin":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "ADMIN_REQUIRED",
            "Only group admins can perform this action.",
        )


async def _build_group_response(
    db: AsyncSession, redis: Redis, group: Group, current_user_id: uuid.UUID
) -> GroupResponse:
    count_res = await db.execute(
        select(func.count()).select_from(GroupMember).where(GroupMember.group_id == group.id)
    )
    member_count = int(count_res.scalar_one())

    last_msg: MessageResponse | None = None
    if group.last_message_id is not None:
        msg_res = await db.execute(select(Message).where(Message.id == group.last_message_id))
        msg = msg_res.scalar_one_or_none()
        if msg is not None:
            last_msg = MessageResponse.model_validate(msg)

    raw_unread = await redis.get(f"unread:{current_user_id}:{group.id}")
    unread_count = int(raw_unread) if raw_unread is not None else 0

    return GroupResponse(
        id=group.id,
        name=group.name,
        avatar_url=group.avatar_url,
        description=group.description,
        created_by=group.created_by,
        last_message=last_msg,
        last_message_at=group.last_message_at,
        unread_count=unread_count,
        member_count=member_count,
        created_at=group.created_at,
    )


async def _build_group_detail(
    db: AsyncSession, redis: Redis, group: Group, current_user_id: uuid.UUID
) -> GroupDetailResponse:
    base = await _build_group_response(db, redis, group, current_user_id)
    rows = await db.execute(
        select(GroupMember, User)
        .join(User, User.id == GroupMember.user_id)
        .where(GroupMember.group_id == group.id)
        .order_by(GroupMember.joined_at.asc())
    )
    members = [
        GroupMemberResponse(
            user_id=gm.user_id,
            username=u.username,
            display_name=u.display_name,
            avatar_url=u.avatar_url,
            role=gm.role,
            last_read_message_id=gm.last_read_message_id,
            is_muted=gm.is_muted,
            joined_at=gm.joined_at,
        )
        for gm, u in rows.all()
    ]
    return GroupDetailResponse(**base.model_dump(), members=members)


async def create_group(
    db: AsyncSession, redis: Redis, current_user_id: uuid.UUID, payload: CreateGroupRequest
) -> GroupDetailResponse:
    unique_ids = set(payload.member_ids)
    unique_ids.discard(current_user_id)

    if unique_ids:
        existing_users = await db.execute(select(User.id).where(User.id.in_(unique_ids)))
        found_ids = set(existing_users.scalars().all())
        missing = unique_ids - found_ids
        if missing:
            raise AppError(
                status.HTTP_404_NOT_FOUND,
                "USER_NOT_FOUND",
                "One or more member_ids do not exist.",
            )

    group = Group(
        name=payload.name.strip(),
        avatar_url=payload.avatar_url,
        description=payload.description,
        created_by=current_user_id,
    )
    db.add(group)
    await db.flush()

    db.add(GroupMember(group_id=group.id, user_id=current_user_id, role="admin"))
    for uid in unique_ids:
        db.add(GroupMember(group_id=group.id, user_id=uid, role="member"))

    await db.commit()
    await db.refresh(group)
    await redis.delete(f"group:members:{group.id}")

    return await _build_group_detail(db, redis, group, current_user_id)


async def list_groups(
    db: AsyncSession,
    redis: Redis,
    current_user_id: uuid.UUID,
    cursor: str | None,
    limit: int,
) -> GroupListResponse:
    stmt = (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.user_id == current_user_id)
    )
    if cursor is not None:
        cursor_dt = _decode_cursor(cursor)
        stmt = stmt.where(
            or_(
                Group.last_message_at < cursor_dt,
                and_(Group.last_message_at.is_(None), Group.created_at < cursor_dt),
            )
        )

    stmt = stmt.order_by(desc(Group.last_message_at), desc(Group.created_at)).limit(limit + 1)
    rows = list((await db.execute(stmt)).scalars().all())

    has_more = len(rows) > limit
    page = rows[:limit]
    items = [await _build_group_response(db, redis, g, current_user_id) for g in page]

    next_cursor: str | None = None
    if has_more and page:
        last_item = page[-1]
        next_cursor = _encode_cursor(last_item.last_message_at or last_item.created_at)

    return GroupListResponse(items=items, next_cursor=next_cursor)


async def get_group(
    db: AsyncSession, redis: Redis, group_id: uuid.UUID, current_user_id: uuid.UUID
) -> GroupDetailResponse:
    group, _ = await _get_group_and_member(db, group_id, current_user_id)
    return await _build_group_detail(db, redis, group, current_user_id)


async def update_group(
    db: AsyncSession,
    redis: Redis,
    group_id: uuid.UUID,
    current_user_id: uuid.UUID,
    payload: UpdateGroupRequest,
) -> GroupDetailResponse:
    group, member = await _get_group_and_member(db, group_id, current_user_id)
    _require_admin(member)

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(group, field, value.strip() if field == "name" and value else value)

    await db.commit()
    await db.refresh(group)
    return await _build_group_detail(db, redis, group, current_user_id)


async def leave_or_delete_group(
    db: AsyncSession, redis: Redis, group_id: uuid.UUID, current_user_id: uuid.UUID
) -> None:
    group, member = await _get_group_and_member(db, group_id, current_user_id)

    count_res = await db.execute(
        select(func.count()).select_from(GroupMember).where(GroupMember.group_id == group_id)
    )
    total_members = int(count_res.scalar_one())

    if total_members <= 1:
        await db.delete(group)
    else:
        await db.delete(member)

    await db.commit()
    await redis.delete(f"group:members:{group_id}")
    await redis.delete(f"unread:{current_user_id}:{group_id}")


async def add_members(
    db: AsyncSession,
    redis: Redis,
    group_id: uuid.UUID,
    current_user_id: uuid.UUID,
    member_ids: list[uuid.UUID],
) -> GroupDetailResponse:
    group, caller = await _get_group_and_member(db, group_id, current_user_id)
    _require_admin(caller)

    unique_ids = set(member_ids)
    existing_users = await db.execute(select(User.id).where(User.id.in_(unique_ids)))
    found_ids = set(existing_users.scalars().all())
    if unique_ids - found_ids:
        raise AppError(
            status.HTTP_404_NOT_FOUND,
            "USER_NOT_FOUND",
            "One or more member_ids do not exist.",
        )

    existing_members_res = await db.execute(
        select(GroupMember.user_id).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id.in_(unique_ids),
        )
    )
    already_in = set(existing_members_res.scalars().all())

    for uid in unique_ids - already_in:
        db.add(GroupMember(group_id=group_id, user_id=uid, role="member"))

    await db.commit()
    await redis.delete(f"group:members:{group_id}")
    return await _build_group_detail(db, redis, group, current_user_id)


async def remove_member(
    db: AsyncSession,
    redis: Redis,
    group_id: uuid.UUID,
    target_user_id: uuid.UUID,
    current_user_id: uuid.UUID,
) -> None:
    _, caller = await _get_group_and_member(db, group_id, current_user_id)
    if target_user_id != current_user_id:
        _require_admin(caller)

    target_res = await db.execute(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == target_user_id,
        )
    )
    target = target_res.scalar_one_or_none()
    if target is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Member not found in group.")

    await db.delete(target)
    await db.commit()
    await redis.delete(f"group:members:{group_id}")
    await redis.delete(f"unread:{target_user_id}:{group_id}")


async def update_member_role(
    db: AsyncSession,
    redis: Redis,
    group_id: uuid.UUID,
    target_user_id: uuid.UUID,
    current_user_id: uuid.UUID,
    role: str,
) -> GroupDetailResponse:
    group, caller = await _get_group_and_member(db, group_id, current_user_id)
    _require_admin(caller)

    target_res = await db.execute(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == target_user_id,
        )
    )
    target = target_res.scalar_one_or_none()
    if target is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Member not found in group.")

    target.role = role
    await db.commit()
    return await _build_group_detail(db, redis, group, current_user_id)


async def list_messages(
    db: AsyncSession,
    group_id: uuid.UUID,
    current_user_id: uuid.UUID,
    cursor: str | None,
    limit: int,
) -> MessageListResponse:
    await _get_group_and_member(db, group_id, current_user_id)

    stmt = select(Message).where(Message.chat_type == "group", Message.chat_id == group_id)
    if cursor is not None:
        stmt = stmt.where(Message.created_at < _decode_cursor(cursor))

    stmt = stmt.order_by(desc(Message.created_at)).limit(limit + 1)
    rows = list((await db.execute(stmt)).scalars().all())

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
    group_id: uuid.UUID,
    current_user_id: uuid.UUID,
    payload: SendMessageRequest,
) -> MessageResponse:
    group, _ = await _get_group_and_member(db, group_id, current_user_id)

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
        chat_type="group",
        chat_id=group.id,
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

    group.last_message_id = msg.id
    group.last_message_at = now
    await db.commit()
    await db.refresh(msg)

    # Increment unread count for all other group members.
    members_res = await db.execute(
        select(GroupMember.user_id).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id != current_user_id,
        )
    )
    for uid in members_res.scalars().all():
        await redis.incr(f"unread:{uid}:{group_id}")

    return MessageResponse.model_validate(msg)


async def edit_message(
    db: AsyncSession,
    group_id: uuid.UUID,
    msg_id: uuid.UUID,
    current_user_id: uuid.UUID,
    content: str,
) -> MessageResponse:
    await _get_group_and_member(db, group_id, current_user_id)

    result = await db.execute(
        select(Message).where(
            Message.id == msg_id,
            Message.chat_type == "group",
            Message.chat_id == group_id,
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
    group_id: uuid.UUID,
    msg_id: uuid.UUID,
    current_user_id: uuid.UUID,
) -> None:
    _, member = await _get_group_and_member(db, group_id, current_user_id)

    result = await db.execute(
        select(Message).where(
            Message.id == msg_id,
            Message.chat_type == "group",
            Message.chat_id == group_id,
        )
    )
    msg = result.scalar_one_or_none()
    if msg is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Message not found.")
    if msg.sender_id != current_user_id and member.role != "admin":
        raise AppError(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "Only the sender or a group admin can delete this message.",
        )

    msg.content = ""
    msg.deleted_at = datetime.now(timezone.utc)
    await db.commit()


async def mark_read(
    db: AsyncSession,
    redis: Redis,
    group_id: uuid.UUID,
    current_user_id: uuid.UUID,
    last_read_message_id: uuid.UUID,
) -> None:
    _, member = await _get_group_and_member(db, group_id, current_user_id)

    msg_res = await db.execute(
        select(Message).where(
            Message.id == last_read_message_id,
            Message.chat_type == "group",
            Message.chat_id == group_id,
        )
    )
    if msg_res.scalar_one_or_none() is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Message not found in this group.")

    member.last_read_message_id = last_read_message_id
    await db.commit()
    await redis.set(f"unread:{current_user_id}:{group_id}", 0)
