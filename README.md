# Notes App

Full-stack notes application: private rich-text notes per user, search, import/export
and real-time updates.

**Stack:** React 19 + Vite (frontend) · Node.js 22 + Express 5 (backend) · MySQL 8.4
via `mysql2` + Knex migrations · JWT auth · Pino logging · Mocha/Chai and Jest/RTL
tests · SonarQube analysis.

See [Roadmap.md](./Roadmap.md) for the requirement-by-requirement plan and
[PLAN.md](./PLAN.md) for the implementation decisions.

## Repository layout

```
backend/          Express API (controllers → services → repositories)
frontend/         React app
docker-compose.yml   MySQL for local dev (+ app and quality profiles)
sonar-project.properties
```

## Local development

Prerequisites: Node 22+, Docker (for MySQL).

```bash
cp .env.example .env                 # compose defaults
docker compose up -d db              # MySQL on :3306

cd backend
cp .env.example .env
npm install
npm run migrate
npm run dev                          # http://localhost:5000

cd ../frontend
cp .env.example .env
npm install
npm run dev                          # http://localhost:5173
```

### Containerised demo

```bash
docker compose --profile app up -d --build
# web app  → http://localhost:8200
# API      → http://localhost:8100
```

## Scripts

Backend: `npm run dev`, `npm start`, `npm run lint`, `npm run migrate`,
`npm test`, `npm run test:coverage`.

Frontend: `npm run dev`, `npm run build`, `npm run lint`,
`npm test`, `npm run test:coverage`.

## Testing & coverage

Backend tests run on Mocha/Chai/Sinon/Supertest against a dedicated
`notes_app_test` database; coverage is collected with `c8` (Istanbul-compatible
V8 coverage) because the codebase is native ESM, and written to
`backend/coverage/lcov.info`.

```bash
cd backend && npm run test:coverage   # statements 95.9%, branches 90.0%
cd frontend && npm run test:coverage  # statements 90.2%, branches 78.9%
```

Frontend tests run on Jest + React Testing Library and write
`frontend/coverage/lcov.info`. Both reports are the inputs for the SonarQube
quality gate (Phase 8).

## Environment variables

Backend: `PORT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`, `CLIENT_URL`, `LOG_LEVEL`.
Frontend: `VITE_API_URL`, `VITE_SOCKET_URL`.

Never commit `.env` files; keep `.env.example` in sync.
