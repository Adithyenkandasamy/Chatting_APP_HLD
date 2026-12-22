# Commands Cheat Sheet

Quick commands to run the project locally without remembering all the flags.

---

## 1. Start Database & Cache (Postgres + Redis)

Run these once in the background:

```bash
docker compose up -d postgres redis
```

Check if they are running:

```bash
docker compose ps
```

---

## 2. Run Backend Instances (Custom Ports)

Since the backend is stateless, you can spin up as many instances as you want on different ports sharing the same Postgres & Redis:

```bash
# Terminal 1 - Backend on port 8000
docker compose run --rm -p 8000:8000 --no-deps backend

# Terminal 2 - Backend on port 8001
docker compose run --rm -p 8001:8000 --no-deps backend
```

Or run the default stack with Nginx load balancer in front:

```bash
docker compose up --build
```

---

## 3. Run Backend Without Docker (Local Uvicorn)

If you prefer running Python directly on your machine (with Postgres & Redis still in Docker):

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

Run tests:

```bash
cd backend
pytest
```

---

## 4. Run Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

Check types, lint, and production build:

```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```

---

## 5. Stop Everything

```bash
docker compose down
```

To also wipe database & Redis volumes (fresh start):

```bash
docker compose down -v
```
