# Chatting App — API Design

Base URL: `/api/v1`

All protected endpoints require:
```http
Authorization: Bearer <access_token>
```

---

## 1. Auth & Users

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/auth/register` | Create a new account |
| `POST` | `/auth/login` | Authenticate and issue access + refresh tokens |
| `POST` | `/auth/refresh` | Rotate expired access token using refresh token |
| `POST` | `/auth/logout` | Revoke current refresh token / session |
| `GET` | `/auth/me` | Get the currently authenticated user |
| `PATCH` | `/users/me` | Update display name, avatar, bio |
| `GET` | `/users/search?q=` | Search users by username, email, or phone |
| `GET` | `/users/:userId/presence` | Fallback check for `online` status or `last_seen` |

---

## 2. One-to-One Chat (`/chats/direct`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/chats/direct` | List all 1-on-1 chats (cursor-paginated, ordered by latest message, with unread count) |
| `POST` | `/chats/direct` | Start or return existing 1-on-1 chat (`{ recipient_id }`) |
| `GET` | `/chats/direct/:chatId` | Get chat metadata and the other participant's info |
| `GET` | `/chats/direct/:chatId/messages?cursor=&limit=` | Load message history (cursor-paginated, newest first) |
| `POST` | `/chats/direct/:chatId/messages` | Send a message (include `client_message_id` for idempotency) |
| `PATCH` | `/chats/direct/:chatId/messages/:msgId` | Edit a message |
| `DELETE` | `/chats/direct/:chatId/messages/:msgId` | Delete a message (`?scope=me\|everyone`) |
| `POST` | `/chats/direct/:chatId/read` | Mark messages up to `last_read_message_id` as read |
| `DELETE` | `/chats/direct/:chatId` | Hide/delete chat for the current user |

---

## 3. Group Chat (`/chats/groups`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/chats/groups` | List all groups the user belongs to |
| `POST` | `/chats/groups` | Create a new group (`name`, `avatar_url`, `member_ids`) |
| `GET` | `/chats/groups/:groupId` | Get group metadata and participants |
| `PATCH` | `/chats/groups/:groupId` | Update group name, avatar, or description |
| `DELETE` | `/chats/groups/:groupId` | Leave group (or delete if admin) |
| `POST` | `/chats/groups/:groupId/members` | Add member(s) to the group |
| `DELETE` | `/chats/groups/:groupId/members/:userId` | Remove / kick a member |
| `PATCH` | `/chats/groups/:groupId/members/:userId` | Update member role (`admin` / `member`) |
| `GET` | `/chats/groups/:groupId/messages?cursor=&limit=` | Load group message history (cursor-paginated) |
| `POST` | `/chats/groups/:groupId/messages` | Send a group message (with `client_message_id`) |
| `PATCH` | `/chats/groups/:groupId/messages/:msgId` | Edit a group message |
| `DELETE` | `/chats/groups/:groupId/messages/:msgId` | Delete a group message |
| `POST` | `/chats/groups/:groupId/read` | Update the user's `last_read_message_id` in the group |

> For very large groups, paginate participants separately via `GET /chats/groups/:groupId/members?cursor=&limit=`.

---

## 4. Notifications (`/notifications`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/notifications?cursor=&limit=` | List in-app notifications (mentions, invites, missed messages) |
| `GET` | `/notifications/unread-count` | Get unread notification badge count |
| `POST` | `/notifications/:id/read` | Mark a single notification as read |
| `POST` | `/notifications/read-all` | Mark all notifications as read |
| `POST` | `/notifications/devices` | Register FCM / APNs push token |
| `DELETE` | `/notifications/devices/:deviceId` | Unregister push token on logout |
| `PATCH` | `/notifications/preferences` | Mute/unmute DMs, groups, or specific chats |

---

## 5. Real-Time WebSocket (`/ws`)

Use **one shared WebSocket connection** per user. Every chat event carries `chat_type: "direct" | "group"` and `chat_id`.

### Client → Server
- `message.send` — `{ client_message_id, chat_type, chat_id, content, type, reply_to_id }`
- `message.delivered` — `{ chat_type, chat_id, message_id }`
- `message.read` — `{ chat_type, chat_id, last_read_message_id }`
- `typing.start` / `typing.stop` — `{ chat_type, chat_id }`
- `ping` — heartbeat

### Server → Client
- `message.ack` — `{ client_message_id, message_id, status, created_at }`
- `message.new` — full message payload
- `message.updated` / `message.deleted` — edit or tombstone sync
- `message.receipt` — `{ chat_type, chat_id, message_id, user_id, status: "delivered" | "read" }`
- `typing.update` — `{ chat_type, chat_id, user_id, is_typing }`
- `presence.update` — `{ user_id, status: "online" | "offline", last_seen }`
- `group.updated` — group rename, member added/removed, role changed

---

## 6. Common Conventions

- **Pagination:** Cursor-based (`?cursor=<opaque_token>&limit=30`) on all list/message endpoints.
- **Idempotency:** Clients send a UUID `client_message_id` when sending messages so retries do not create duplicates.
- **Authorization:** Direct and group endpoints must return `403 Forbidden` (or `404`) if the caller is not a participant.
- **Error format:**
  ```json
  {
    "error": {
      "code": "FORBIDDEN",
      "message": "You are not a participant of this chat."
    }
  }
  ```
