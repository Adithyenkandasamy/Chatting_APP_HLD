import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class UpdateProfileRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    avatar_url: str | None = Field(default=None, max_length=2048)
    bio: str | None = Field(default=None, max_length=300)


class PublicUserResponse(BaseModel):
    id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    bio: str | None = None
    last_seen_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class PresenceResponse(BaseModel):
    user_id: uuid.UUID
    status: Literal["online", "offline"]
    last_seen: datetime | None = None
