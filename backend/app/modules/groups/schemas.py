import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.direct_chats.schemas import MessageResponse


class CreateGroupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=2048)
    description: str | None = Field(default=None, max_length=500)
    member_ids: list[uuid.UUID] = Field(default_factory=list)


class UpdateGroupRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=2048)
    description: str | None = Field(default=None, max_length=500)


class AddMembersRequest(BaseModel):
    member_ids: list[uuid.UUID] = Field(min_length=1)


class UpdateMemberRoleRequest(BaseModel):
    role: Literal["admin", "member"]


class GroupMemberResponse(BaseModel):
    user_id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None = None
    role: Literal["admin", "member"]
    last_read_message_id: uuid.UUID | None = None
    is_muted: bool = False
    joined_at: datetime


class GroupResponse(BaseModel):
    id: uuid.UUID
    name: str
    avatar_url: str | None = None
    description: str | None = None
    created_by: uuid.UUID | None = None
    last_message: MessageResponse | None = None
    last_message_at: datetime | None = None
    unread_count: int = 0
    member_count: int = 0
    created_at: datetime


class GroupDetailResponse(GroupResponse):
    members: list[GroupMemberResponse] = Field(default_factory=list)


class GroupListResponse(BaseModel):
    items: list[GroupResponse]
    next_cursor: str | None = None
