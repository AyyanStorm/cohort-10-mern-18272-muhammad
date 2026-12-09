# Implementation Plan — Notes App

This is the working plan derived from [Roadmap.md](./Roadmap.md). It records the
decisions I am locking in, how each phase will be verified, and the open questions
that need Tahir's input before the relevant phase. Phases are executed strictly in
order, one branch at a time, with a report at the end of each.

---

## 1. Scope

Full-stack Notes app: JWT auth, per-user private notes, rich text (TipTap), search,
import/export, Socket.IO real-time updates, profile screen. Production practices:
Pino logging, global exception handling, Mocha/Chai + Jest tests, SonarQube,
feature-branch Git workflow, Render/Vercel deployment.

Non-goals: multi-user collaboration, sharing links, attachments, version history.

---

## 2. Locked decisions

| Area | Decision | Why |
|---|---|---|
| Backend | Node 22 + Express 5, **JavaScript** (ESM) | Roadmap mandate; ESM matches the existing repo style |
| Data access | **Knex 3** query builder + `mysql2` driver, **migrations** (`knex migrate`) | Roadmap allows Knex or Sequelize; Knex keeps SQL explicit, makes FULLTEXT indexes and pagination predictable, and is trivially stubable with Sinon in repository tests |
| Schema | Migrations only, no manual SQL. `users`, `notes` exactly per roadmap + one extra `revoked_tokens` table | Reproducible schema; logout needs server-side revocation that survives restarts |
| Auth | JWT access token, 1 h expiry, `bcrypt` cost 12, `Authorization: Bearer` | Roadmap mandate |
| Logout | JWT `jti` + expiry stored in `revoked_tokens`; `authMiddleware` rejects revoked tokens | "Logged server-side" without inventing a session store |
| Validation | **Joi** schemas + shared `validate` middleware | Roadmap allows Joi/express-validator; schema objects test cleanly |
| Sanitization | `sanitize-html` on note `title`/`content` (whitelist tags) | Roadmap mandate (XSS) |
| Logging | Pino + `pino-http`, `pino-pretty` in dev, `authorization` + password fields redacted | Roadmap mandate |
| Real-time | Socket.IO, JWT in handshake, room `user:<id>`, events `note:created/updated/deleted` | Roadmap mandate |
| Frontend | React 19 + Vite 8, React Router 7, axios, TipTap 3, react-hot-toast | Current stable versions, matches roadmap screens |
| Backend tests | Mocha + Chai + Sinon + Supertest, `nyc` coverage → `lcov` | Roadmap mandate |
| Frontend tests | Jest 30 + React Testing Library + `jsdom`, babel-jest | Roadmap mandate |
| Quality | ESLint 9 flat config + Prettier; SonarQube analysis via `sonar-project.properties` | Roadmap mandate |
| Git | `main` → `develop` → `feature/*` (PR merged into `develop`); `develop` → `main` per milestone; Conventional Commits | Roadmap mandate |
| Ports (local) | backend `5000`, Vite `5173`, MySQL `3306`, SonarQube `9000` | Verified free on this host; avoids ports used by other projects (3000, 4000, 6200, 7100, 7200) |
| Demo ports (external) | containerised stack: API `8100`, web `8200` (0.0.0.0) | Keeps the externally reachable demo Tahir already asked for |

### Proposed deviations (need confirmation)

1. **Extra table `revoked_tokens`** — required for correct server-side logout.
2. **`docker-compose.yml` with profiles** — default `up` = MySQL + SonarQube (roadmap §5);
   `--profile app` adds containerised backend/frontend on 8100/8200 for external demo.
3. **SonarQube hosting** — local container vs SonarCloud (see §8 and open questions).
4. **Repo migration** — replace the Task Board sample in this repo with the Notes app
   at repo root (history preserved in Git), instead of keeping two apps side by side.

---

## 3. Target repository layout

```
.
├── backend/
│   ├── src/
│   │   ├── config/         # env.js, db.js (knex), logger.js
│   │   ├── controllers/    # auth, user, note (HTTP only)
│   │   ├── services/       # business rules, ownership checks, events
│   │   ├── repositories/   # Knex queries, no HTTP knowledge
│   │   ├── db/
│   │   │   ├── migrations/ # knex migrations
│   │   │   └── seeds/      # dev seed (optional)
│   │   ├── middlewares/    # auth, errorHandler, validate, requestId
│   │   ├── routes/         # api router, auth/user/note routes
│   │   ├── sockets/        # io setup + JWT handshake auth
│   │   ├── utils/          # AppError, asyncHandler, jwt, sanitize
│   │   ├── app.js          # express app (no listen)
│   │   └── server.js       # http + socket.io, graceful shutdown
│   ├── tests/              # unit (services, controllers, repos) + integration
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/            # axios instance + endpoints
│   │   ├── components/     # ui, editor, layout, ProtectedRoute, ErrorBoundary
│   │   ├── context/        # AuthContext, SocketContext
│   │   ├── hooks/          # useNotes, useDebounce, useAuth
│   │   ├── pages/          # Login, Signup, Dashboard, NoteEditor, Profile
│   │   ├── utils/          # token storage, formatting, errors
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── src/__tests__/      # Jest + RTL
│   ├── nginx.conf          # demo container only
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml      # mysql, sonarqube (+ app profile)
├── sonar-project.properties
├── .env.example
├── .gitignore
├── README.md
├── Roadmap.md
└── PLAN.md
```

---

## 4. Environment variables

Backend (`.env.example`):

```
NODE_ENV=development
PORT=5000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=notes_app
DB_USER=notes_user
DB_PASSWORD=change-me
JWT_SECRET=change-me-32-bytes-min
JWT_EXPIRES_IN=1h
BCRYPT_ROUNDS=12
CLIENT_URL=http://localhost:5173
LOG_LEVEL=debug
```

Frontend (`.env.example`): `VITE_API_URL=http://localhost:5000/api`,
`VITE_SOCKET_URL=http://localhost:5000`.

Never committed: `.env`, coverage, keys. `.env.example` kept in sync every phase.

---

## 5. Phase plan

Each phase ends with: lint + tests green, branch pushed, PR into `develop`, phase
report (what works, what is verified, what remains). No phase starts before the
previous one is merged.

### Phase 0 — Setup & Git workflow
**Branch:** `main` → `develop` (then `feature/project-setup`)
- Create `develop`, protect the flow `feature/* → develop → main`.
- Remove the Task Board sample (pending confirmation), scaffold `backend/` and
  `frontend/` from the layout above (Express 5 + Vite React 19).
- ESLint 9 flat config + Prettier in both, `npm run lint` wired.
- `.gitignore`, `.env.example` files, `docker-compose.yml` (MySQL + SonarQube),
  README skeleton, Roadmap.md/PLAN.md committed.
- **Verify:** `npm run lint` clean in both; backend boots and answers `/health`;
  Vite dev server serves the starter page; `docker compose up -d` brings MySQL up
  and migrations directory exists.

### Phase 1 — Backend foundation
**Branch:** `feature/backend-foundation`
- `app.js`/`server.js` split, config env loader, Knex connection + migrations `users`,
  `notes` (incl. FULLTEXT), `revoked_tokens`.
- Pino logger + `pino-http` (request id, redaction), `AppError`, `asyncHandler`,
  `errorHandler`, 404 handler, `/health`.
- Indexes/FKs per roadmap §6; `knex migrate:latest` reproducible from scratch.
- **Verify:** migrate on empty DB; JSON logs contain method/url/status/duration/reqId;
  forced error → clean JSON envelope + logged stack; `/health` returns ok.

### Phase 2 — Authentication
**Branch:** `feature/auth`
- Repository → service → controller for signup/login/logout; Joi validation;
  duplicate email; bcrypt hash; JWT issue; `revoked_tokens` on logout;
  `authMiddleware`; `GET /users/me`.
- Activity logs (`auth.signup`, `auth.login`, `auth.logout`) with user id only.
- Mocha tests: service (hash/verify, duplicate), controller (status mapping),
  repository (Sinon-stubbed Knex), Supertest for the three auth routes + `/users/me`
  (valid, missing, expired, revoked token).
- **Verify:** signup → login → me → logout → me returns 401; tests green.

### Phase 3 — Notes CRUD
**Branch:** `feature/notes-api`
- Repository/service/controller/routes for notes, every query scoped by `user_id`.
- Joi validation, `sanitize-html` on write, pagination (`page`,`limit` caps),
  sort whitelist, 403 vs 404 semantics, note activity logs.
- Tests per layer + Supertest integration: full CRUD, cross-user access denied
  (the key security test), invalid ids, oversized payloads.
- **Verify:** two users cannot read/update/delete each other's notes; suite green.

### Phase 4 — Frontend foundation & auth UI
**Branch:** `feature/frontend-auth`
- Router, axios instance + JWT interceptor (401 → logout), `AuthContext`
  (token in localStorage, refresh on boot via `/users/me`), Signup/Login pages with
  inline validation, `ProtectedRoute`, ErrorBoundary, toast layer.
- Jest setup (babel-jest, jsdom, RTL): Login/Signup forms, AuthContext, ProtectedRoute.
- **Verify:** signup/login redirect to dashboard; refresh keeps session; unauth
  access redirects to login; Jest green.

### Phase 5 — Dashboard & editor
**Branch:** `feature/notes-ui`
- Dashboard: notes grid/list, loading/empty/error states, debounced search input
  (wired fully in Phase 6), New Note, delete with confirm modal, date display.
- Editor: title + TipTap toolbar (bold, italic, underline, H2/H3, bullet/ordered,
  link, undo/redo), create/edit modes, save/cancel back to dashboard, unsaved-change guard.
- Responsive layout (mobile → desktop), accessible labels/focus states.
- Jest: Dashboard, NoteCard, NoteEditor (TipTap mocked), delete confirm.
- **Verify:** create → edit → delete round trip against the real API; tests green.

### Phase 6 — Optional features (one branch each)
- `feature/search-filter`: backend FULLTEXT `MATCH…AGAINST` with `LIKE` fallback,
  `?from/?to` on `created_at`, sort whitelist; frontend debounced search + filters.
- `feature/import-export`: `GET /notes/export` JSON download (Content-Disposition);
  `POST /notes/import` (multer memory, 2 MB cap, Joi schema, per-note validation,
  dedupe by title+content, returns `{imported, skipped, errors}`), UI summary.
- `feature/realtime`: Socket.IO JWT auth, per-user rooms, emit on create/update/delete,
  dashboard reacts without refetch (refetch fallback), reconnection handling.
- `feature/profile`: `/users/me` page (name, email, joined date, logout).
- Each: Mocha tests (service + route) and Jest tests (component), then merge.
- **Verify:** each feature demonstrated end-to-end (curl + browser), tests green.

### Phase 7 — Testing & coverage hardening
**Branch:** `feature/testing-hardening`
- Fill coverage gaps; `nyc` backend, Jest `--coverage` frontend; both emit `lcov`.
- Add `test`, `test:coverage` scripts; document thresholds.
- **Verify:** `npm run test:coverage` ≥ 80% statements/branches/functions/lines in
  both, all suites green, lcov files present.

### Phase 8 — SonarQube
**Branch:** `feature/sonarqube`
- `sonar-project.properties` (sources/tests/exclusions, both lcov paths).
- Run analysis, fix bugs/vulnerabilities/smells until Quality Gate passes
  (no new bugs/vulns, coverage ≥ 80%, duplication < 3%).
- Add Quality Gate summary/screenshot to README.
- **Verify:** analysis report shows gate PASS with the configured thresholds.
- **Blocker risk:** RAM (see §8 and open questions).

### Phase 9 — Deployment
**Branch:** `release/v1.0`
- Managed MySQL (Aiven/Railway), run migrations against it.
- Render web service (root `backend/`, health `/health`, env from §4 + `NODE_ENV=production`).
- Vercel frontend (`VITE_API_URL`, `VITE_SOCKET_URL`), CORS + Socket.IO CORS to the
  Vercel domain, cookie-free JWT flow.
- Production smoke test (signup → login → CRUD → search → import/export → realtime → profile).
- Merge to `main`, tag `v1.0.0`.
- **Verify:** live URLs pass the full flow; logs visible in Render dashboard.
- **Blocker:** account access/tokens for Render, Vercel, managed MySQL.

### Phase 10 — Docs & final review
**Branch:** `docs/final`
- README: overview, stack, setup, env vars, scripts, API reference, screenshots,
  live URLs, architecture notes; final checklist against Roadmap §10.
- **Verify:** fresh-clone setup works following only the README.

---

## 6. Cross-cutting standards (applied from Phase 1 onward)

- Success/error envelope: `{success, data}` / `{success:false, error:{code,message}}`.
- Controllers: HTTP only, no SQL. Services: rules + ownership. Repositories: Knex only.
- Every controller wrapped in `asyncHandler`; all errors become `AppError`.
- Never log passwords, tokens, or `authorization` headers (redaction + explicit rules).
- Ownership: every note query includes `user_id` from `req.user.id`; IDs from params
  are validated as positive ints.
- Rate limiting on `/auth/*`; `helmet`; CORS whitelist from `CLIENT_URL`.
- Small functions, early returns, no nested ternaries — keeps SonarQube clean.

---

## 7. Test strategy

- **Backend unit:** services (Sinon-stubbed repositories), controllers (stubbed
  services, assert status/envelope), repositories (Sinon-stubbed Knex chain or
  test DB via `knex` transaction rollback).
- **Backend integration:** Supertest against `app.js` with a test database
  (`notes_app_test`), migrations in `before`, truncation between tests.
- **Frontend:** RTL for pages/components with mocked `api/` module and Socket.IO;
  AuthContext with mocked axios; no snapshot-only tests.
- **Coverage:** ≥ 80% on new code, reports committed as CI artifacts (not in Git).

---

## 8. SonarQube approach

Two viable paths; both use the same `sonar-project.properties`:

- **A. Local SonarQube container** (roadmap literal): `sonarqube:lts-community` +
  Postgres in compose, port 9000. Needs ~2 GB RAM; this host has 7.8 GB total with
  **2.3 GB available** and 31 other containers running. Running it means stopping
  or shrinking other workloads, and setting `vm.max_map_count=262144`.
- **B. SonarCloud** (repo is public → free): same analyzer, no local server, no RAM
  pressure, gives a hosted Quality Gate link for the README.

Recommendation: **B**, with compose still containing the SonarQube service so the
roadmap's local option remains available.

---

## 9. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| RAM pressure (2.3 GB free) | SonarQube/Elasticsearch OOM | SonarCloud, or stop idle containers before analysis |
| Jest + Vite/ESM transforms | flaky frontend tests | babel-jest with explicit presets, mock ESM-only deps |
| MySQL FULLTEXT on LONGTEXT | search quirks (min token length) | `MATCH…AGAINST BOOLEAN` + `LIKE` fallback, tested |
| Socket.IO auth in tests | hangs in Jest/Mocha | inject fake io, close servers in `after` hooks |
| Render/Vercel/MySQL credentials | Phase 9 blocked | collect before Phase 9 |
| Port collisions on this host | container start failures | fixed port map in §2; checked free |

---

## 10. Open questions (need answers before the named phase)

1. **Replace the Task Board demo?** (before Phase 0) — build Notes at repo root and
   remove the sample, or keep the sample under `sample/`?
2. **SonarQube: local container or SonarCloud?** (before Phase 8) — recommend SonarCloud
   given RAM; compose keeps the local service either way.
3. **External demo stack on 8100/8200:** keep it (compose `app` profile) alongside the
   Render/Vercel deployment? Assume yes unless told otherwise.
4. **Deployment accounts** (before Phase 9): who owns the Render / Vercel / managed-MySQL
   resources, and how should credentials be provided (never in Git)?

---

## 11. Next action

On approval: Phase 0 — create `develop`, replace the sample scaffold with the Notes
app skeleton, wire ESLint/Prettier, compose (MySQL + SonarQube), env examples, and
first conventional commit. Then report and stop.
