# Chatting App — High-Level Design (HLD)

This document describes the overall architecture and core real-time flows for the chatting app. For REST endpoints and WebSocket event names, see [API_DESIGN.md](./API_DESIGN.md).

---

## 1. System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Web App"]
        Mobile["Mobile App (iOS / Android)"]
    end

    LB["Load Balancer / API Gateway"]

    subgraph Services["Backend Services"]
        Auth["Auth & User Service"]
        Direct["Direct Chat Service"]
        Group["Group Chat Service"]
        WS["WebSocket Gateway (multiple instances)"]
        Notif["Notification Service"]
    end

    subgraph Data["Data & Messaging Layer"]
        Redis["Redis (Presence + Pub/Sub + Cache)"]
        Queue["Message Queue (Kafka / RabbitMQ)"]
        DB["Primary DB (Postgres / Mongo / Cassandra)"]
        Push["FCM / APNs"]
    end

    Web & Mobile -- "REST (HTTPS)" --> LB
    Web & Mobile -- "WebSocket (WSS)" --> LB

    LB --> Auth
    LB --> Direct
    LB --> Group
    LB --> WS

    Auth --> DB
    Direct --> DB
    Group --> DB

    WS <--> Redis
    WS --> Direct
    WS --> Group
    Direct --> Queue
    Group --> Queue
    Queue --> Notif
    Notif --> Push
    Push -. "Offline Push" .-> Mobile
```

### Component Responsibilities
| Component | Responsibility |
|---|---|
| **API Gateway / Load Balancer** | TLS termination, rate limiting, JWT verification, routes REST & sticky/long-lived WS connections. |
| **Auth & User Service** | Register/login, JWT + refresh tokens, profile updates, user search. |
| **Direct Chat Service** | 1-on-1 chats, message persistence, idempotency (`client_message_id`), edit/delete, read receipts. |
| **Group Chat Service** | Group CRUD, members/roles, group message persistence, fan-out to members. |
| **WebSocket Gateway** | Holds active client sockets, handles `ping`/`pong`, receives and pushes real-time events. |
| **Redis** | Tracks who is online (`online:<user_id>` with TTL), which WS server owns a user, and Pub/Sub routing across WS instances. |
| **Message Queue** | Decouples message persistence from push notifications and async fan-out (especially for large groups). |
| **Notification Service** | Stores in-app notifications, respects mute preferences, sends offline push via FCM/APNs. |

---

## 2. One-to-One Message Flow

```mermaid
sequenceDiagram
    participant A as User A
    participant WSA as WS Gateway 1
    participant Chat as Direct Chat Service
    participant DB as Database
    participant Redis as Redis (Presence & Pub/Sub)
    participant WSB as WS Gateway 2
    participant Q as Message Queue
    participant Notif as Notification Service
    participant B as User B

    A->>WSA: message.send (client_message_id, chat_id, content)
    WSA->>Chat: Persist message
    Chat->>DB: INSERT message (unique client_message_id)
    Chat-->>WSA: Saved (message_id, created_at)
    WSA-->>A: message.ack (status: "sent")

    WSA->>Redis: Check online:<user_B>
    alt User B is Online
        Redis-->>WSA: Connected on WS Gateway 2
        WSA->>Redis: Publish to channel user:<user_B>
        Redis->>WSB: Forward event
        WSB->>B: message.new
        B-->>WSB: message.delivered
        WSB->>Redis: Publish receipt to user:<user_A>
        Redis->>WSA: Forward receipt
        WSA-->>A: message.receipt (delivered)
    else User B is Offline
        Redis-->>WSA: Not found / offline
        Chat->>Q: Enqueue offline notification event
        Q->>Notif: Consume event
        Notif->>B: Push notification (FCM / APNs)
    end
```

---

## 3. Group Chat Fan-out Flow

```mermaid
sequenceDiagram
    participant A as Sender (User A)
    participant WS1 as WS Gateway 1
    participant Group as Group Chat Service
    participant DB as Database
    participant Q as Message Queue
    participant Worker as Fan-out Worker
    participant Redis as Redis Pub/Sub
    participant Notif as Notification Service

    A->>WS1: message.send (chat_type: "group", chat_id, content)
    WS1->>Group: Validate membership & save
    Group->>DB: INSERT group message
    Group-->>WS1: Saved (message_id)
    WS1-->>A: message.ack (status: "sent")

    Group->>Q: Publish group.message.created
    Q->>Worker: Consume event
    Worker->>DB: Fetch group member IDs
    loop For each member (except sender)
        Worker->>Redis: Check online:<member_id>
        alt Online
            Worker->>Redis: Publish to user:<member_id>
        else Offline
            Worker->>Notif: Queue push notification (respect mute)
        end
    end
```

---

## 4. Offline Sync & Reconnect Flow

```mermaid
flowchart TD
    Drop["Connection drops / App reopened"] --> Reconnect["Reconnect WSS (exponential backoff)"]
    Reconnect --> Auth["Authenticate JWT on /ws"]
    Auth --> Sync["Call REST GET /chats/*/messages?after=<last_seen_id>"]
    Sync --> Merge["Merge missed messages into local state"]
    Merge --> Live["Resume receiving real-time WS events"]
```

---

## 5. Presence & Heartbeat Flow

1. Client connects to `/ws` → WS Gateway sets `online:<user_id> = <ws_server_id>` in Redis with a short TTL (e.g. **60s**).
2. Client sends `ping` every **25–30s** → WS Gateway replies `pong` and refreshes the Redis TTL.
3. If the client disconnects cleanly or the TTL expires (network drop/crash):
   - Redis key expires / is removed.
   - `last_seen` timestamp is updated in the DB/cache.
   - `presence.update` (`offline`) is published to interested contacts.
4. When a client first opens a chat or is reconnecting, it uses the REST fallback `GET /api/v1/users/:userId/presence`.
