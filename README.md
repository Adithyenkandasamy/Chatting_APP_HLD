# Chatting_APP_HLD

High-Level Design (HLD) documentation for a scalable real-time chatting application supporting **Auth**, **One-to-One Chat**, **Group Chat**, and **Notifications**.

## Documentation
- [API Design](docs/API_DESIGN.md) — REST endpoints (`/auth`, `/chats/direct`, `/chats/groups`, `/notifications`) and WebSocket events (`/ws`).
- [High-Level Design](docs/HLD.md) — System architecture and sequence diagrams for 1-on-1, group fan-out, offline sync, and presence.
- [Database Schema](docs/DATABASE_SCHEMA.md) — PostgreSQL tables, relationships, and indexes.
- [Caching, Media & Scaling](docs/SCALING_AND_CACHING.md) — Redis caching keys, presigned S3 media flow, scaling stages, and reliability checklist.
