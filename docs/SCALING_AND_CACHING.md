# Chatting App — Caching, Media & Scaling Strategy

This document covers how to keep the chatting app fast, reliable, and scalable as users and message volume grow.

---

## 1. Caching Strategy (Redis)

Use Redis for **hot, frequently read, or short-lived data**:

| Key Pattern | Value | TTL | Purpose |
|---|---|---|---|
| `online:<user_id>` | `<ws_server_id>` | `60s` (refreshed on `ping`) | Presence & WS routing |
| `presence:last_seen:<user_id>` | Unix timestamp | `24h` | Fast fallback for `last_seen` |
| `user:profile:<user_id>` | JSON (`display_name`, `avatar_url`) | `10m` | Avoid DB hits when rendering chat lists |
| `group:members:<group_id>` | Set of `user_id`s | `5m` | Fast membership check & fan-out |
| `chat:recent:<chat_type>:<chat_id>` | List of last ~50 messages | `10m` | Instant first-page load on chat open |
| `unread:<user_id>:<chat_id>` | Integer counter | No hard TTL (reset on read) | Fast badge count |
| `ratelimit:<user_id>:<action>` | Counter | `1m` | Prevent spam / abuse |

### Cache Invalidation
- **Profile update:** delete `user:profile:<user_id>` on `PATCH /users/me`.
- **Group membership change:** delete `group:members:<group_id>` on add/remove member.
- **New message:** push to `chat:recent:...` (trim to 50) and `INCR` unread counter for offline/non-active recipients.
- **Read receipt:** reset `unread:<user_id>:<chat_id>` to `0`.

---

## 2. Media Upload Flow (Presigned URLs)

Never proxy large images/videos/files through your Node/Go/Python API server or WebSocket. Upload directly to **Object Storage (S3 / GCS)** using presigned URLs.

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Backend API
    participant S3 as Object Storage (S3/GCS)
    participant Worker as Media Worker
    participant CDN as CDN

    C->>API: 1. POST /api/v1/media/upload-url (filename, mime, size)
    API-->>C: 2. Presigned PUT URL + media_id
    C->>S3: 3. PUT file directly to S3
    S3-->>C: 4. 200 OK
    C->>API: 5. POST /api/v1/media/:mediaId/complete
    API->>Worker: 6. Async scan + generate thumbnail
    C->>API: 7. Send message with media_id (REST or WS)
    Note over C,CDN: Receivers load media via signed CDN URL
```

---

## 3. Scaling Bottlenecks & Solutions

| Growth Stage | Bottleneck | Solution |
|---|---|---|
| **1. Single server (MVP)** | None yet | 1 API+WS server, 1 Postgres, 1 Redis |
| **2. Multiple WS servers** | User A on WS1, User B on WS2 | Redis Pub/Sub (channels per `user_id`) + L4/L7 Load Balancer |
| **3. Heavy message traffic** | DB writes & slow history queries | Composite index `(chat_type, chat_id, created_at DESC)`, read replicas for history |
| **4. Large group fan-out** | Sending 1 msg to 10k members blocks sender | Push to Kafka/RabbitMQ → async Fan-out Workers |
| **5. Billions of messages** | Postgres table bloat | Partition/shard `messages` by `(chat_id, month)` or move `messages` to Cassandra/ScyllaDB |

---

## 4. Reliability & Security Essentials

- **Idempotency:** Always enforce `UNIQUE (sender_id, client_message_id)` so retries never duplicate messages.
- **Rate Limiting:** Limit login attempts, message sends per second, and WS connection attempts per IP/user.
- **Backpressure & Reconnect:** Clients reconnect with **exponential backoff + jitter** so a server restart doesn't cause a thundering herd.
- **Message Ordering:** Use server-assigned `created_at` + monotonic ID (UUIDv7 / Snowflake / ULID) so order is consistent across devices.
- **Observability:** Track active WS connections, message delivery latency (p50/p95/p99), Redis hit rate, queue lag, and failed push notifications.
