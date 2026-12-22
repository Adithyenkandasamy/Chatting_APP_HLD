import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.modules.users.schemas import PublicUserResponse


class CreateDirectChatRequest(BaseModel):
    recipient_id: uuid.UUID


class SendMessageRequest(BaseModel):
    client_message_id: uuid.UUID
    content: str = Field(min_length=1, max_length=100000)
    type: Literal["text", "image", "file"] = "text"
    reply_to_id: uuid.UUID | None = None


class EditMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=100000)


class MarkReadRequest(BaseModel):
    last_read_message_id: uuid.UUID


class MessageResponse(BaseModel):
    id: uuid.UUID
    chat_type: Literal["direct", "group"]
    chat_id: uuid.UUID
    sender_id: uuid.UUID
    client_message_id: uuid.UUID
    type: str
    content: str
    reply_to_id: uuid.UUID | None = None
    status: str
    edited_at: datetime | None = None
    deleted_at: datetime | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DirectChatResponse(BaseModel):
    id: uuid.UUID
    participant: PublicUserResponse
    last_message: MessageResponse | None = None
    last_message_at: datetime | None = None
    last_read_message_id: uuid.UUID | None = None
    unread_count: int = 0
    created_at: datetime


class DirectChatListResponse(BaseModel):
    items: list[DirectChatResponse]
    next_cursor: str | None = None


class MessageListResponse(BaseModel):
    items: list[MessageResponse]
    next_cursor: str | None = None
