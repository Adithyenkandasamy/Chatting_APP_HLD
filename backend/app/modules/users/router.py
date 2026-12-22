import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, status
from redis.asyncio import Redis
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.redis import get_redis
from app.modules.auth.deps import get_current_user
from app.modules.auth.models import User
from app.modules.auth.schemas import UserResponse
from app.modules.users.schemas import (
    PresenceResponse,
    PublicUserResponse,
    UpdateProfileRequest,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.patch("/me", response_model=UserResponse)
async def update_me(
    payload: UpdateProfileRequest,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(current_user, field, value)

    await db.commit()
    await db.refresh(current_user)
    await redis.delete(f"user:profile:{current_user.id}")

    return UserResponse.model_validate(current_user)


@router.get("/search", response_model=list[PublicUserResponse])
async def search_users(
    q: str = Query(min_length=1, max_length=100),
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[PublicUserResponse]:
    pattern = f"%{q.strip()}%"
    result = await db.execute(
        select(User)
        .where(
            User.id != current_user.id,
            or_(
                User.username.ilike(pattern),
                User.email.ilike(pattern),
                User.display_name.ilike(pattern),
            ),
        )
        .order_by(User.username.asc())
        .limit(limit)
    )
    return [PublicUserResponse.model_validate(u) for u in result.scalars().all()]


@router.get("/{user_id}/presence", response_model=PresenceResponse)
async def get_user_presence(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
    _: User = Depends(get_current_user),
) -> PresenceResponse:
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "NOT_FOUND", "User not found.")

    is_online = await redis.exists(f"online:{user_id}") > 0
    if is_online:
        return PresenceResponse(user_id=user_id, status="online", last_seen=None)

    cached_last_seen = await redis.get(f"presence:last_seen:{user_id}")
    if cached_last_seen is not None:
        last_seen = datetime.fromtimestamp(float(cached_last_seen), tz=timezone.utc)
    else:
        last_seen = user.last_seen_at

    return PresenceResponse(user_id=user_id, status="offline", last_seen=last_seen)
