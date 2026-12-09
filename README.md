# cohort-10-mern-18272-muhammad

Cohort 10 — MERN (NodeJS+ReactJS) assignment for Muhammad Ayyan Amir

A small but complete three-tier sample application:

- **Frontend** — React 19 + Vite, built to static assets and served by nginx
- **Backend** — Node.js 22 + Express 5 REST API (mysql2 connection pool)
- **Database** — MySQL 8.4 with a schema + seed script that runs on first boot

Everything starts with a single `docker compose up`; the browser only ever talks
to the frontend, which proxies `/api` to the backend over the Compose network.

## Architecture

```
browser :7201
    │
    ▼
┌─────────────────┐      /api/*      ┌─────────────────┐     3306     ┌─────────────┐
│ frontend        │ ───────────────► │ backend         │ ───────────► │ db          │
│ nginx + React   │                  │ Express 5       │              │ MySQL 8.4   │
│ (port 80)       │                  │ (port 5000)     │              │ (port 3306) │
└─────────────────┘                  └─────────────────┘              └─────────────┘
        Docker Compose network: appnet
```

## Quick start

Requirements: Docker Engine 24+ and Docker Compose v2+.

```bash
# 1. (optional) override defaults such as passwords or host ports
cp .env.example .env

# 2. build and start all three services
docker compose up -d --build

# 3. watch the stack become healthy
docker compose ps
```

Then open <http://localhost:7201> (or `http://<host-ip>:7201` from another machine).

Useful follow-ups:

```bash
docker compose logs -f backend     # API logs
docker compose logs -f db          # MySQL logs
docker compose down                # stop and remove containers
docker compose down -v             # also delete the MySQL volume (fresh seed)
```

## Services

- frontend — `./frontend` (node:22 build → nginx:1.29), host **7201** → container 80
- backend — `./backend` (node:22-alpine), host **7101** → container 5000
- db — `mysql:8.4`, host 3307 → container 3306

Host ports `7100` and `7200` are already taken by another stack on this machine, so
this app is published on `7101` (API) and `7201` (web). Both bind to `0.0.0.0`, so
they are reachable from outside the host; override with `BACKEND_PORT` /
`FRONTEND_PORT` in `.env` if you need different numbers.

The backend waits for the MySQL healthcheck (`depends_on: condition: service_healthy`)
and additionally retries the connection on startup, so a slow first boot does not
crash the API. The frontend waits for the backend healthcheck before starting nginx.

## API

Base URL: `http://localhost:7201/api` (through nginx) or `http://localhost:7101/api` (direct).

- `GET /api/health` — service status and database connectivity
- `GET /api/items` — list items (`?completed=true|false` to filter)
- `GET /api/items/:id` — fetch one item
- `POST /api/items` — create an item, body: `{"title": "…", "description": "…"}`
- `PUT /api/items/:id` — update `title`, `description` and/or `completed`
- `DELETE /api/items/:id` — delete an item

```bash
curl -s http://localhost:7201/api/health
curl -s -X POST http://localhost:7201/api/items \
  -H 'Content-Type: application/json' \
  -d '{"title":"Test from curl","description":"Created against the Compose stack"}'
curl -s http://localhost:7201/api/items
```

## Project structure

```
.
├── docker-compose.yml        # the three services + network + volume
├── .env.example              # copy to .env to override defaults
├── backend/
│   ├── Dockerfile            # node:22-alpine, non-root user, healthcheck
│   ├── db/init/01-schema.sql # table + seed rows, run on first DB boot
│   └── src/
│       ├── server.js         # bootstrap, graceful shutdown
│       ├── app.js            # express app, health route, error handling
│       ├── db.js             # mysql2 pool + connection retry
│       └── routes/items.js   # CRUD for items
└── frontend/
    ├── Dockerfile            # multi-stage: vite build → nginx
    ├── nginx.conf            # SPA fallback + /api reverse proxy
    └── src/
        ├── App.jsx           # task board UI
        ├── api.js            # fetch helpers
        ├── main.jsx          # React root
        └── styles.css
```

## Local development without Docker

```bash
# database (or use the Compose db service alone)
docker compose up -d db

# backend
cd backend && npm install && npm run dev     # http://localhost:5000

# frontend
cd frontend && npm install && npm run dev    # http://localhost:5173 (proxies /api)
```

Set `DB_HOST=127.0.0.1 DB_PORT=3307` in the backend environment when running it
outside Compose against the `db` service.

## Configuration

All defaults live in `docker-compose.yml` (`${VAR:-default}`), so the stack works
with no `.env` file. Copy `.env.example` to `.env` to change:

- `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`
- `FRONTEND_PORT`, `BACKEND_PORT`, `DB_PORT`
- `CORS_ORIGIN`
