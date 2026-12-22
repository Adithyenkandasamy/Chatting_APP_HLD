# Chatting App — Database Schema

This schema uses **PostgreSQL** as the primary relational database for the MVP, organized around the four core domains: **Auth & Users**, **One-to-One Chat**, **Group Chat**, and **Notifications**.

---

## ER Overview

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ device_tokens : registers
    users ||--o{ notifications : receives
    users ||--o{ group_members : joins
    groups ||--o{ group_members : has
    direct_chats ||--o{ messages : contains
    groups ||--o{ messages : contains
```

---

## 1. Auth & Users

### `users`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | User ID |
| `username` | `VARCHAR` (UNIQUE) | Handle for search |
| `email` | `VARCHAR` (UNIQUE) | Login identifier |
| `password_hash` | `TEXT` | Argon2 / bcrypt hash |
| `display_name` | `VARCHAR` | Visible name |
| `avatar_url` | `TEXT` | Profile image URL |
| `bio` | `TEXT` | Optional bio/status |
| `last_seen_at` | `TIMESTAMPTZ` | Updated when user goes offline |
| `created_at` | `TIMESTAMPTZ` | Account creation time |

### `sessions`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Session ID |
| `user_id` | `UUID` (FK → `users.id`) | Owner |
| `refresh_token_hash` | `TEXT` | Hashed refresh token |
| `expires_at` | `TIMESTAMPTZ` | Expiration time |
| `revoked_at` | `TIMESTAMPTZ` (NULL) | Set on logout/rotation |

---

## 2. One-to-One Chat

### `direct_chats`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Chat ID |
| `user1_id` | `UUID` (FK → `users.id`) | First participant |
| `user2_id` | `UUID` (FK → `users.id`) | Second participant |
| `user1_last_read_id` | `UUID` (NULL) | Read receipt cursor for `user1` |
| `user2_last_read_id` | `UUID` (NULL) | Read receipt cursor for `user2` |
| `last_message_id` | `UUID` (NULL) | Quick preview in chat list |
| `last_message_at` | `TIMESTAMPTZ` | Sort chats newest first |
| `created_at` | `TIMESTAMPTZ` | Creation time |

- **Unique index:** `(LEAST(user1_id, user2_id), GREATEST(user1_id, user2_id))` to prevent duplicate 1-on-1 chats between the same pair.

---

## 3. Group Chat

### `groups`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Group ID |
| `name` | `VARCHAR` | Group name |
| `avatar_url` | `TEXT` | Group image URL |
| `description` | `TEXT` | Group description |
| `created_by` | `UUID` (FK → `users.id`) | Creator |
| `last_message_id` | `UUID` (NULL) | Quick preview |
| `last_message_at` | `TIMESTAMPTZ` | Sort groups newest first |
| `created_at` | `TIMESTAMPTZ` | Creation time |

### `group_members`
| Column | Type | Notes |
|---|---|---|
| `group_id` | `UUID` (PK, FK → `groups.id`) | Group |
| `user_id` | `UUID` (PK, FK → `users.id`) | Member |
| `role` | `VARCHAR` | `'admin'` \| `'member'` |
| `last_read_message_id` | `UUID` (NULL) | Read receipt & unread tracking |
| `is_muted` | `BOOLEAN` | Mute notifications for this group |
| `joined_at` | `TIMESTAMPTZ` | Join timestamp |

---

## 4. Messages (Shared)

### `messages`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Message ID (or Snowflake/ULID for time ordering) |
| `chat_type` | `VARCHAR` | `'direct'` \| `'group'` |
| `chat_id` | `UUID` | Points to `direct_chats.id` or `groups.id` |
| `sender_id` | `UUID` (FK → `users.id`) | Sender |
| `client_message_id` | `UUID` | Client-generated UUID for idempotency |
| `type` | `VARCHAR` | `'text'` \| `'image'` \| `'file'` \| `'system'` |
| `content` | `TEXT` | Message body |
| `reply_to_id` | `UUID` (NULL) | Optional replied message |
| `status` | `VARCHAR` | `'sent'` \| `'delivered'` \| `'read'` (used for direct chats) |
| `edited_at` | `TIMESTAMPTZ` (NULL) | Set on edit |
| `deleted_at` | `TIMESTAMPTZ` (NULL) | Soft delete / tombstone |
| `created_at` | `TIMESTAMPTZ` | Send time |

- **Unique index:** `(sender_id, client_message_id)` so retries never create duplicate rows.
- **History index:** `(chat_type, chat_id, created_at DESC)` for fast cursor-paginated message loading.

---

## 5. Notifications

### `notifications`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Notification ID |
| `user_id` | `UUID` (FK → `users.id`) | Recipient |
| `type` | `VARCHAR` | `'message'` \| `'mention'` \| `'group_invite'` |
| `title` | `VARCHAR` | Short heading |
| `body` | `TEXT` | Notification text |
| `reference_type` | `VARCHAR` | `'direct'` \| `'group'` |
| `reference_id` | `UUID` | Related chat or group ID |
| `is_read` | `BOOLEAN` | Read state |
| `created_at` | `TIMESTAMPTZ` | Timestamp |

### `device_tokens`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Token record ID |
| `user_id` | `UUID` (FK → `users.id`) | Owner |
| `platform` | `VARCHAR` | `'ios'` \| `'android'` \| `'web'` |
| `token` | `TEXT` (UNIQUE) | FCM / APNs push token |
| `updated_at` | `TIMESTAMPTZ` | Last refreshed |

---

## Scaling Note
Start with **PostgreSQL** for everything. If `messages` grows to billions of rows, move `messages` to a wide-column store like **Cassandra / ScyllaDB** partitioned by `(chat_id, time_bucket)`.
