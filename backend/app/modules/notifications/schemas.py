import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class NotificationResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    type: str
    title: str
    body: str
    reference_type: str | None = None
    reference_id: uuid.UUID | None = None
    is_read: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    next_cursor: str | None = None


class UnreadCountResponse(BaseModel):
    unread_count: int


class RegisterDeviceRequest(BaseModel):
    platform: Literal["ios", "android", "web"]
    token: str = Field(min_length=1, max_length=4096)


class DeviceTokenResponse(BaseModel):
    id: uuid.UUID
    platform: str
    token: str
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UpdatePreferencesRequest(BaseModel):
    mute_direct: bool | None = None
    mute_groups: bool | None = None


class PreferencesResponse(BaseModel):
    user_id: uuid.UUID
    mute_direct: bool
    mute_groups: bool
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
