# Relay — Scalable Real-Time Chat System & HLD

A full-stack, real-time messaging platform and High-Level Design (HLD) reference implementation built with **Next.js 16 (PWA)**, **FastAPI**, **PostgreSQL**, **Redis (Presence & Pub/Sub)**, and **Nginx**.

> **Design Reference:** [Designing a Scalable Chat System](https://towardsdev.com/designing-a-scalable-chat-system-3e99024e15a9)

---

## System Architecture

```text
                        ┌──────────────────────────────┐
                        │     Nginx Load Balancer      │
                        │   (Port 8000: HTTP + /ws)    │
                        └──────────────┬───────────────┘
                                       │
                        ┌──────────────┼───────────────┐
                        ▼              ▼               ▼
               ┌─────────────┐  ┌─────────────┐  ┌─────────────┐
               │  backend-1  │  │  backend-2  │  │  backend-3  │
               │FastAPI + /ws│  │FastAPI + /ws│  │FastAPI + /ws│
               └──────┬──────┘  └──────┬──────┘  └──────┬──────┘
                      │                │                │
                      └────────────────┼────────────────┘
                                       │
                        ┌──────────────┴───────────────┐
                        ▼                              ▼
              ┌──────────────────┐           ┌──────────────────┐
              │      Redis       │           │    PostgreSQL    │
              │ Presence & PubSub│           │ Permanent History│
              └──────────────────┘           └──────────────────┘
```

### How Cross-Node Real-Time Delivery Works
1. Clients maintain a single persistent WebSocket (`/ws?token=...`) routed through **Nginx** (`resolver 127.0.0.11`) to any available `backend` replica.
2. Each `backend` node subscribes to `ws:user:{user_id}` channels in **Redis Pub/Sub** via `ConnectionManager`.
3. When User A sends a message on `backend-1`, the message is persisted to **PostgreSQL** (with idempotent `client_message_id` deduplication) and published to `ws:user:{recipient_id}` in **Redis**, delivering `message.new` in real time even if User B is connected to `backend-2` or `backend-3`.
4. Offline users receive an in-app notification record and can read locally cached chat history until they reconnect.

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS v4 | Responsive UI, landing page, installable PWA (`manifest.ts`, `sw.js`) |
| **Backend** | FastAPI, Python 3.13+, SQLAlchemy (Async), Pydantic v2 | Modular REST API, JWT auth, WebSocket gateway |
| **Real-Time & Cache** | Redis 7 (`redis.asyncio`) | Cross-node Pub/Sub fan-out, online/offline presence TTL, unread counters |
| **Database** | PostgreSQL 16 (`asyncpg`) | Permanent message history, users, sessions, groups, notifications |
| **Load Balancer** | Nginx 1.27 (Alpine) | HTTP & WebSocket reverse proxy across scaled backend replicas |
| **Testing & CI** | Pytest, `loadtest.py`, GitHub Actions | Unit/integration tests, async WS load testing, automated CI pipeline |

---

## Core Features

### Frontend & Installable PWA (`frontend/`)
- **1-on-1 & Group Chats:** Instant user search, group creation modal, member invitations, and per-chat unread badges.
- **Long-Form Messaging:** Supports up to **100,000 characters** per message with inline edit/delete, date dividers, typing indicators, and delivery/read receipts (`✓` sent, `✓✓` delivered, blue `✓✓` read).
- **Offline Support & Caching:** Persists last active chat and recent messages in `localStorage` for offline reading while disabling new sends until the WebSocket reconnects.
- **Progressive Web App (PWA):** Installable on mobile and desktop with custom icons and an offline app-shell Service Worker (`public/sw.js`).

### Backend & Reliability (`backend/`)
- **Authentication:** JWT access + rotating refresh tokens, `bcrypt` password hashing offloaded via `asyncio.to_thread`, and session revocation.
- **Idempotency & Pagination:** UUID `client_message_id` prevents duplicate writes on retries; cursor-based pagination (`?cursor=&limit=`) keeps history queries fast.
- **Observability & Health:** `/health` (liveness) and `/readyz` (verifying PostgreSQL `SELECT 1` and Redis `PING`).

---

## Load Test Benchmarks

Tested with [`backend/loadtest.py`](backend/loadtest.py) against **3 scaled FastAPI nodes** behind **Nginx** (`40` concurrent WebSocket users, `20` chat pairs, `200` messages, including user registration, chat creation, and history reads):

| Metric | Before Optimization | After Optimization (`asyncio.to_thread` + `pool_size=20`) |
|---|---|---|
| **Total Duration** | `14.24s` | **`2.72s`** |
| **Messages Delivered** | `170 / 200` (`3` timeouts) | **`200 / 200` (`0` errors)** |
| **Throughput** | `11.9 msgs/sec` | **`73.6 msgs/sec`** |
| **Avg E2E WS Latency** | `46.6 ms` | **`51.1 ms`** |
| **Max E2E WS Latency** | `984.3 ms` | **`175.4 ms`** |

---

## Quick Start

### 1. Start Backend Stack (Nginx + Scaled Backends + PostgreSQL + Redis)
```bash
docker compose up --build --scale backend=3
```
- Load-balanced API & WebSocket gateway: `http://localhost:8000`
- Health / Readiness check: `http://localhost:8000/readyz`

*(Alternatively, run a single local backend against `backend/.env`:)*
```bash
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Start Frontend (Next.js + PWA)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

### 3. Run Load Test & Tests
```bash
# Async REST + WebSocket load test
cd backend
.venv/bin/python loadtest.py --url http://localhost:8000 --pairs 20 --messages 10

# Backend test suite
pytest
```

```bash
# Frontend checks
cd frontend
npx tsc --noEmit && npm run lint && npm run build
```

---

## Project Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── core/          # Config, async DB pool, Redis client, exceptions, lifespan
│   │   ├── modules/       # auth, users, direct_chats, groups, notifications
│   │   └── ws/            # WebSocket handler & Redis Pub/Sub ConnectionManager
│   ├── tests/             # Pytest suite (SQLite + FakeRedis fixtures)
│   ├── loadtest.py        # Concurrent REST + WebSocket load tester
│   └── Dockerfile
├── frontend/
│   ├── public/            # PWA icons & Service Worker (sw.js)
│   └── src/               # Next.js App Router, LandingPage, ChatApp, PWA manifest
├── infra/nginx/           # Nginx HTTP & WebSocket load-balancer config
├── .github/workflows/     # GitHub Actions CI pipeline
├── docs/                  # Architecture & HLD documentation
│   ├── HLD.md
│   ├── API_DESIGN.md
│   ├── DATABASE_SCHEMA.md
│   └── SCALING_AND_CACHING.md
├── docker-compose.yml
└── COMMANDS.md
```
