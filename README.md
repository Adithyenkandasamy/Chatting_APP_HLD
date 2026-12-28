# ⚡ Relay — Real-Time Chat System & HLD

A full-stack, real-time messaging application and High-Level Design (HLD) implementation built with **Next.js 16 (PWA)**, **FastAPI**, **PostgreSQL**, **Redis (Presence & Pub/Sub)**, and **Nginx** 🚀

> 📚 **System Design Reference:** [Designing a Scalable Chat System](https://towardsdev.com/designing-a-scalable-chat-system-3e99024e15a9)

---

## ✨ What's Included

### 🎨 Frontend & PWA (`frontend/`)
- **Landing Page & Auth:** Clean dark-monochrome landing page (`LandingPage.tsx`) with interactive chat preview, plus JWT login/register (`AuthForm.tsx`).
- **Real-Time Chat Workspace:** 1-on-1 direct chats and group channels (`ChatApp.tsx`, `Sidebar.tsx`, `MessageList.tsx`, `Composer.tsx`).
- **Long-Form Messaging:** Supports messages up to **100,000 characters** with idempotent `client_message_id`, inline editing/deleting, typing indicators, and WhatsApp-style delivery/read ticks (`✓` / `✓✓`).
- **Live Presence & Notifications:** Real-time online/offline status dots, group invite modal (`AddMemberModal.tsx`), and an unread notifications drawer (`NotificationsDrawer.tsx`).
- **Offline Support & Caching:** Caches last opened chat and recent messages in `localStorage` for offline reading; blocks sending until WebSocket reconnects.
- **Installable Mobile/Desktop PWA:** Web App Manifest (`manifest.ts`), custom Relay app icons (`public/icons/`), and offline app-shell Service Worker (`public/sw.js`).

### ⚙️ Backend & Real-Time Engine (`backend/`)
- **FastAPI Async API:** Modular architecture (`auth`, `users`, `direct_chats`, `groups`, `notifications`) with cursor-based pagination and `AppError` handling.
- **WebSocket Gateway (`/ws`):** Single shared WebSocket per user handling `message.send`, `message.ack`, `message.new`, `typing.start/stop`, `message.read`, and `ping` heartbeats.
- **Redis Pub/Sub Fan-Out (`app/ws/manager.py`):** Subscribes to `ws:user:{user_id}` channels so messages, typing events, and receipts work seamlessly **across multiple scaled backend instances**.
- **PostgreSQL Persistence:** Permanent chat history, user sessions, group memberships, and notification records.
- **Health & Readiness:** `/health` and `/readyz` (verifying both PostgreSQL and Redis).

### ⚖️ Infrastructure, Load Testing & CI/CD
- **Nginx Load Balancer (`infra/nginx/nginx.conf`):** Dynamic Docker DNS resolution (`127.0.0.11`) routing HTTP & WebSocket (`/ws`) traffic across scaled `backend` replicas on port `8000`.
- **Docker Compose (`docker-compose.yml`):** Single root compose file running `postgres`, `redis`, scalable `backend` (`8001–8003`), and `nginx` (`8000`).
- **Load Tester (`backend/loadtest.py`):** Async REST + WebSocket load test measuring throughput (`msgs/sec`), WS Ack latency, E2E delivery latency, and history read latency.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Automated `tsc --noEmit`, `eslint`, `next build`, `pytest`, and `docker compose config` validation.

---

## 🏗️ Architecture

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

---

## 🚀 How to Run Everything

### 1. Start the Backend Stack (Nginx + Scaled Backends + Postgres + Redis)
```bash
docker compose up --build --scale backend=3
```
Nginx will load-balance all 3 backend nodes at **http://localhost:8000**.

*(Or run a single local backend with your `backend/.env`:)*
```bash
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend (Next.js + PWA)
```bash
cd frontend
npm install
npm run dev
```
Open **http://localhost:3000** in your browser.

### 3. Run the Load Test
Against Nginx (port `8000`):
```bash
cd backend
.venv/bin/python loadtest.py --url http://localhost:8000 --pairs 20 --messages 10
```

---

## 📁 Project Structure

- `frontend/` — Next.js 16 + React 19 + Tailwind CSS v4 PWA client.
- `backend/` — FastAPI async API, WebSocket + Redis Pub/Sub server, tests, and `loadtest.py`.
- `infra/nginx/` — Nginx reverse proxy & WebSocket load balancer configuration.
- `.github/workflows/` — GitHub Actions CI pipeline.
- `COMMANDS.md` — Quick local development command cheat sheet.
- `docs/` — System design specifications ([HLD](docs/HLD.md), [API Design](docs/API_DESIGN.md), [Database Schema](docs/DATABASE_SCHEMA.md), [Scaling & Caching](docs/SCALING_AND_CACHING.md)).
