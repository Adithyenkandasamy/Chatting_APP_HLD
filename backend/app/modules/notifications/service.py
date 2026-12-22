import uuid
from datetime import datetime, timezone

from fastapi import status
from sqlalchemy import desc, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.modules.direct_chats.service import _decode_cursor, _encode_cursor
from app.modules.notifications.models import (
    DeviceToken,
    Notification,
    NotificationPreference,
)
from app.modules.notifications.schemas import (
    DeviceTokenResponse,
    NotificationListResponse,
    NotificationResponse,
    PreferencesResponse,
    RegisterDeviceRequest,
    UnreadCountResponse,
    UpdatePreferencesRequest,
)


async def create_notification(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    notif_type: str,
    title: str,
    body: str,
    reference_type: str | None = None,
    reference_id: uuid.UUID | None = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        type=notif_type,
        title=title,
        body=body,
        reference_type=reference_type,
        reference_id=reference_id,
    )
    db.add(notif)
    await db.commit()
    await db.refresh(notif)
    return notif


async def list_notifications(
    db: AsyncSession,
    user_id: uuid.UUID,
    cursor: str | None,
    limit: int,
) -> NotificationListResponse:
    stmt = select(Notification).where(Notification.user_id == user_id)
    if cursor is not None:
        stmt = stmt.where(Notification.created_at < _decode_cursor(cursor))

    stmt = stmt.order_by(desc(Notification.created_at)).limit(limit + 1)
    rows = list((await db.execute(stmt)).scalars().all())

    has_more = len(rows) > limit
    page = rows[:limit]
    next_cursor = _encode_cursor(page[-1].created_at) if has_more and page else None

    return NotificationListResponse(
        items=[NotificationResponse.model_validate(n) for n in page],
        next_cursor=next_cursor,
    )


async def get_unread_count(db: AsyncSession, user_id: uuid.UUID) -> UnreadCountResponse:
    result = await db.execute(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user_id, Notification.is_read.is_(False))
    )
    return UnreadCountResponse(unread_count=int(result.scalar_one()))


async def mark_read(
    db: AsyncSession, user_id: uuid.UUID, notification_id: uuid.UUID
) -> NotificationResponse:
    result = await db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
    )
    notif = result.scalar_one_or_none()
    if notif is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Notification not found.")

    notif.is_read = True
    await db.commit()
    await db.refresh(notif)
    return NotificationResponse.model_validate(notif)


async def mark_all_read(db: AsyncSession, user_id: uuid.UUID) -> None:
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    await db.commit()


async def register_device(
    db: AsyncSession, user_id: uuid.UUID, payload: RegisterDeviceRequest
) -> DeviceTokenResponse:
    result = await db.execute(select(DeviceToken).where(DeviceToken.token == payload.token))
    device = result.scalar_one_or_none()

    if device is None:
        device = DeviceToken(
            user_id=user_id,
            platform=payload.platform,
            token=payload.token,
        )
        db.add(device)
    else:
        device.user_id = user_id
        device.platform = payload.platform
        device.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(device)
    return DeviceTokenResponse.model_validate(device)


async def unregister_device(
    db: AsyncSession, user_id: uuid.UUID, device_id: uuid.UUID
) -> None:
    result = await db.execute(
        select(DeviceToken).where(
            DeviceToken.id == device_id,
            DeviceToken.user_id == user_id,
        )
    )
    device = result.scalar_one_or_none()
    if device is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "Device token not found.")

    await db.delete(device)
    await db.commit()


async def update_preferences(
    db: AsyncSession, user_id: uuid.UUID, payload: UpdatePreferencesRequest
) -> PreferencesResponse:
    result = await db.execute(
        select(NotificationPreference).where(NotificationPreference.user_id == user_id)
    )
    prefs = result.scalar_one_or_none()

    if prefs is None:
        prefs = NotificationPreference(
            user_id=user_id,
            mute_direct=bool(payload.mute_direct) if payload.mute_direct is not None else False,
            mute_groups=bool(payload.mute_groups) if payload.mute_groups is not None else False,
        )
        db.add(prefs)
    else:
        updates = payload.model_dump(exclude_unset=True)
        for field, value in updates.items():
            if value is not None:
                setattr(prefs, field, value)
        prefs.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(prefs)
    return PreferencesResponse.model_validate(prefs)
