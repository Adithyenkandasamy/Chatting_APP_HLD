# ⚡ Relay — Real-Time Chat System

A full-stack, real-time messaging application built with **Next.js 16**, **FastAPI**, **PostgreSQL**, **Redis**, and **Nginx** 🚀

> 📚 **System Design Reference:** [Designing a Scalable Chat System](https://towardsdev.com/designing-a-scalable-chat-system-3e99024e15a9)

---

## ✨ Features

- 💬 **One-on-One & Group Chats:** Direct messages and multi-member group channels with invite support.
- 📝 **Long-Form Messaging:** Send and receive messages up to **100,000 characters** with idempotent `client_message_id` delivery, editing, deleting, and read/delivery receipts (`✓` / `✓✓`).
- 🟢 **Live Presence:** Real-time online/offline status and typing indicators over WebSockets.
- 📴 **Offline Support:** Read cached conversation history when offline; sending is paused until the WebSocket reconnects.
- 🔐 **Auth & Notifications:** JWT access/refresh authentication and an unread notifications inbox.
- ⚖️ **Load-Balanced Backend:** Nginx reverse proxy distributing HTTP & WebSocket traffic across multiple FastAPI nodes, backed by Redis and PostgreSQL.

---

## 🏗️ Architecture

```text
                        ┌──────────────────────────────┐
                        │     Nginx Load Balancer      │
                        │   (HTTP + WebSocket Proxy)   │
                        └──────────────┬───────────────┘
                                       │
                        ┌──────────────┴───────────────┐
                        ▼                              ▼
               ┌────────────────┐             ┌────────────────┐
               │   backend-1    │             │   backend-2    │
               │ FastAPI + /ws  │             │ FastAPI + /ws  │
               └────────┬───────┘             └────────┬───────┘
                        │                              │
                        └──────────────┬───────────────┘
                                       │
                        ┌──────────────┴───────────────┐
                        ▼                              ▼
              ┌──────────────────┐           ┌──────────────────┐
              │      Redis       │           │    PostgreSQL    │
              │ Presence & Cache │           │ Permanent History│
              └──────────────────┘           └──────────────────┘
```

---

## 🚀 How to Run

### 1. Start the Backend Stack (Nginx + Backend + PostgreSQL + Redis)
```bash
docker compose up --build
```
Or run multiple backend instances / custom ports:
```bash
# Scale backend replicas behind Nginx
docker compose up --build --scale backend=2

# Or run a single backend on a custom port
BACKEND_PORT=8001 docker compose up backend
```

### 2. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```
Open **http://localhost:3000** in your browser.

---

## 📁 Project Structure

- `frontend/` — Next.js 16 + React 19 + Tailwind CSS v4 web client.
- `backend/` — FastAPI async API & WebSocket server (`auth`, `users`, `direct_chats`, `groups`, `notifications`, `ws`).
- `infra/nginx/` — Nginx reverse proxy & WebSocket load balancer configuration.
- `.github/workflows/` — GitHub Actions CI pipeline (`tsc`, `eslint`, `next build`, `pytest`, `docker compose`).
- `docs/` — Architecture & design specs:
  - [High-Level Design](docs/HLD.md)
  - [API Design](docs/API_DESIGN.md)
  - [Database Schema](docs/DATABASE_SCHEMA.md)
  - [Scaling & Caching](docs/SCALING_AND_CACHING.md)
