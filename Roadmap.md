# Notes App — Project Roadmap

> **Instructions for the AI agent:** Build this project phase by phase, in order. Complete every task in a phase, run its tests, commit on the specified branch, and only then move to the next phase. Do not skip phases. After each phase, report what was done and what remains. Ask before deviating from the stack or decisions below.

---

## 1. Project Overview

A full-stack Notes web application where authenticated users can create, edit, delete, search, import and export their own private notes, with rich text editing and real-time updates. The project emphasises production practices: structured logging, global exception handling, unit testing, code-quality analysis, and Git workflow.

## 2. Final Decisions (do not change)

| Area | Decision |
|---|---|
| Backend | Node.js + Express, **JavaScript** (no TypeScript) |
| Database | **MySQL** (using `mysql2` driver + Sequelize or Knex; agent picks one and sticks to it) |
| Frontend | React.js (Vite), JavaScript |
| Auth | **JWT** (access token; bcrypt password hashing) |
| Rich text editor | Agent's choice — **default: TipTap** (stores HTML) |
| Logging | **Pino** + `pino-http` |
| Backend tests | **Mocha + Chai** (+ Sinon, Supertest) |
| Frontend tests | **Jest** + React Testing Library |
| Code quality | **SonarQube** (+ ESLint, Prettier) |
| Real-time | **Socket.IO** |
| VCS | Git, GitHub, feature-branch workflow |
| Deployment | Frontend → **Vercel**, Backend → **Render**, MySQL → managed cloud MySQL (e.g. Aiven / Railway free tier) |

## 3. Features

### Required
- Sign up, log in, log out (JWT)
- Notes belong to the authenticated user only (strict ownership checks)
- Create / read / update / delete notes
- Rich text editing
- Dashboard listing user's notes
- Pino logging: events, errors, HTTP request/response, user activity
- Global exception-handling middleware (logs via Pino)
- Unit tests (controllers, services, data-access layer)
- SonarQube analysis
- Git with branching and merging

### Optional (all included)
- Search and filter notes
- Export / import notes (file)
- Real-time updates (Socket.IO)
- User Profile screen (user details + logout)

## 4. Screens

1. **Sign Up / Log In** — forms; redirect to dashboard on success.
2. **Dashboard** — list of user's notes, search/filter bar, "New Note" button, import/export controls, navigate to editor.
3. **Note Editor** (screen or modal) — title field, rich text editor, Save and Cancel; returns to dashboard.
4. **User Profile** — user details, Logout button.

## 5. Repository Structure

```
notes-app/
├── backend/
│   ├── src/
│   │   ├── config/          # env, db, logger config
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── repositories/    # data-access layer
│   │   ├── models/ or db/   # schema, migrations
│   │   ├── middlewares/     # auth, errorHandler, validate, requestLogger
│   │   ├── routes/
│   │   ├── sockets/
│   │   ├── utils/           # AppError, helpers
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/               # Mocha/Chai
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/             # axios instance + endpoints
│   │   ├── components/
│   │   ├── context/         # AuthContext, SocketContext
│   │   ├── pages/           # Login, Signup, Dashboard, NoteEditor, Profile
│   │   ├── hooks/
│   │   ├── utils/
│   │   └── App.jsx
│   ├── src/__tests__/       # Jest
│   └── package.json
├── sonar-project.properties
├── docker-compose.yml       # local MySQL + SonarQube
├── .gitignore
├── README.md
└── Roadmap.md
```

## 6. Database Schema (MySQL)

```sql
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE notes (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NOT NULL,
  title      VARCHAR(255) NOT NULL,
  content    LONGTEXT,                -- rich text (HTML)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notes_user (user_id),
  FULLTEXT INDEX ft_notes_search (title, content)
);
```

Use migrations (not manual SQL) so the schema is reproducible.

## 7. API Design

Base path: `/api`. All `/notes` and `/users` routes require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/signup` | Register user |
| POST | `/auth/login` | Login, returns JWT + user |
| POST | `/auth/logout` | Logout (logged server-side; client discards token) |
| GET | `/users/me` | Current user profile |
| GET | `/notes` | List own notes; supports `?search=`, `?sort=`, `?from=&to=`, pagination |
| GET | `/notes/:id` | Get one note (owner only) |
| POST | `/notes` | Create note |
| PUT | `/notes/:id` | Update note |
| DELETE | `/notes/:id` | Delete note |
| GET | `/notes/export` | Export all own notes as JSON file |
| POST | `/notes/import` | Import notes from uploaded JSON file |
| GET | `/health` | Health check (for Render) |

**Response format:** `{ success: boolean, data?: any, error?: { code, message } }`

**Validation:** use `express-validator` or `joi` on every input. Sanitize rich-text HTML on the backend (`sanitize-html` or DOMPurify) to prevent XSS.

## 8. Cross-Cutting Requirements

### Logging (Pino)
- Central logger in `config/logger.js`; JSON logs in production, `pino-pretty` in development.
- `pino-http` middleware logs every request/response (method, URL, status, duration, request id). **Redact** `authorization` headers and passwords.
- Log user activity: signup, login, logout, note created/updated/deleted, import/export.
- Log all caught exceptions with stack trace.

### Exception Handling
- Custom `AppError` class (statusCode, code, message, isOperational).
- Async wrapper for controllers so errors flow to middleware.
- Global `errorHandler` middleware (last in chain): logs via Pino, returns clean JSON, hides stack traces in production.
- Also handle `unhandledRejection` and `uncaughtException` (log, then graceful shutdown).
- Frontend: axios interceptor + React Error Boundary + user-friendly toasts.

### Security
- bcrypt (cost ≥ 10), JWT secret from env, token expiry (e.g. 1h), `helmet`, `cors` (whitelist the Vercel domain), rate limiting on auth routes.
- Every note query must be scoped by `user_id`.

---

## 9. Phased Roadmap

### Phase 0 — Setup & Git Workflow
**Branch:** `main` → `develop`
- [ ] Create GitHub repo, initialise Git, add `.gitignore` (node_modules, .env, coverage).
- [ ] Create `develop` branch; all work happens on `feature/*` branches merged into `develop` via PR; `develop` → `main` at the end of each milestone.
- [ ] Scaffold `backend/` (npm init, Express) and `frontend/` (Vite + React).
- [ ] Set up ESLint + Prettier in both.
- [ ] Add `.env.example` files and `docker-compose.yml` (MySQL for local dev).
- [ ] Write initial `README.md`.
- **Commit convention:** Conventional Commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- **Done when:** both apps start, lint passes, first commit pushed.

### Phase 1 — Backend Foundation (Logging, Errors, DB)
**Branch:** `feature/backend-foundation`
- [ ] Express app structure (`app.js` separate from `server.js` for testability).
- [ ] MySQL connection + migrations for `users` and `notes`.
- [ ] Pino logger + `pino-http` request logging.
- [ ] `AppError`, async handler, global error middleware, 404 handler.
- [ ] `/health` endpoint.
- **Done when:** server runs, DB connects, requests are logged as JSON, a forced error returns a clean JSON response and is logged.

### Phase 2 — Authentication
**Branch:** `feature/auth`
- [ ] Repository → Service → Controller layers for auth.
- [ ] Signup (validation, duplicate email check, bcrypt hash), login (JWT), logout.
- [ ] `authMiddleware` verifying JWT and attaching `req.user`.
- [ ] `GET /users/me`.
- [ ] Log auth events (never log passwords/tokens).
- [ ] Mocha/Chai tests for auth service, controller, repository (mock DB with Sinon).
- **Done when:** a user can sign up, log in, and call a protected route; tests pass.

### Phase 3 — Notes CRUD API
**Branch:** `feature/notes-api`
- [ ] Notes repository, service, controller, routes (all scoped by `user_id`).
- [ ] Input validation + HTML sanitization.
- [ ] 403/404 handling for notes not owned / not found.
- [ ] Pagination on list endpoint.
- [ ] Log note activity.
- [ ] Mocha/Chai tests for each layer + Supertest integration tests for routes.
- **Done when:** full CRUD works and one user can never access another user's notes (tested).

### Phase 4 — Frontend Foundation & Auth UI
**Branch:** `feature/frontend-auth`
- [ ] React Router setup, axios instance with JWT interceptor, `AuthContext`.
- [ ] Sign Up and Log In pages with form validation and error display.
- [ ] `ProtectedRoute` component; redirect to dashboard on login.
- [ ] Global Error Boundary + toast notifications.
- [ ] Jest + RTL tests for forms, AuthContext, ProtectedRoute.
- **Done when:** user can sign up, log in, stay logged in on refresh, and be redirected when unauthenticated.

### Phase 5 — Dashboard & Note Editor
**Branch:** `feature/notes-ui`
- [ ] Dashboard: fetch and display notes (cards/list), empty and loading states, "New Note" button, delete with confirmation.
- [ ] Note Editor: title + rich text editor (TipTap by default; toolbar for bold, italic, underline, headings, lists, links), Save and Cancel, create vs. edit mode.
- [ ] Return to dashboard after save/cancel.
- [ ] Responsive layout.
- [ ] Jest tests for Dashboard, NoteCard, NoteEditor.
- **Done when:** full create/edit/delete flow works from the UI.

### Phase 6 — Optional Features
**Branch:** `feature/search-filter`, `feature/import-export`, `feature/realtime`, `feature/profile`
- [ ] **Search & Filter:** backend `?search=` using FULLTEXT (fallback `LIKE`), date filter, sort; frontend debounced search bar + filter controls.
- [ ] **Export/Import:** export all notes as JSON download; import with file validation (size/type/schema), duplicate handling, summary of imported notes.
- [ ] **Real-time (Socket.IO):** authenticate sockets with JWT, per-user rooms; emit `note:created`, `note:updated`, `note:deleted`; dashboard updates live across tabs/devices.
- [ ] **User Profile screen:** name, email, joined date, Logout button.
- [ ] Tests for each feature (Mocha backend, Jest frontend).
- **Done when:** each feature works end-to-end and has tests.

### Phase 7 — Testing & Coverage
**Branch:** `feature/testing-hardening`
- [ ] Ensure Mocha/Chai covers controllers, services, repositories (use `nyc` for coverage).
- [ ] Ensure Jest covers critical components, hooks, contexts.
- [ ] Target **≥ 80% coverage** on new code; generate `lcov` reports for SonarQube.
- [ ] Add `npm test` and `npm run test:coverage` scripts in both projects.
- **Done when:** all tests pass and coverage targets are met.

### Phase 8 — SonarQube Integration
**Branch:** `feature/sonarqube`
- [ ] Run SonarQube locally via Docker (add to `docker-compose.yml`).
- [ ] Create `sonar-project.properties` (sources, tests, exclusions, `lcov` report paths for backend and frontend).
- [ ] Configure JavaScript quality profile and a Quality Gate (no new bugs/vulnerabilities, coverage ≥ 80%, duplication < 3%).
- [ ] Run `sonar-scanner`, fix all bugs, vulnerabilities, and code smells.
- [ ] Add screenshot or summary of the passing Quality Gate to README.
- **Done when:** Quality Gate passes.

### Phase 9 — Deployment
**Branch:** `release/v1.0`
- [ ] Provision managed MySQL; run migrations against it.
- [ ] Deploy backend to **Render** (env vars: `DB_*`, `JWT_SECRET`, `CLIENT_URL`, `NODE_ENV`; health check path `/health`).
- [ ] Deploy frontend to **Vercel** (env var: `VITE_API_URL`, `VITE_SOCKET_URL`).
- [ ] Configure CORS and Socket.IO CORS for the Vercel domain.
- [ ] Smoke-test the full flow on production.
- [ ] Merge `release/v1.0` → `main`, tag `v1.0.0`.
- **Done when:** the live app supports signup, login, CRUD, search, import/export, real-time, and profile.

### Phase 10 — Documentation & Final Review
**Branch:** `docs/final`
- [ ] Complete README: overview, tech stack, setup steps, env variables, scripts, API docs (or Swagger), screenshots, live URLs.
- [ ] Verify Git history shows proper branching/merging.
- [ ] Final checklist review (Section 10).

---

## 10. Definition of Done (Final Checklist)

- [ ] Sign up / log in / log out work with JWT
- [ ] Notes are private per user
- [ ] Create / edit / delete notes with rich text
- [ ] Dashboard, Note Editor, Profile screens complete
- [ ] Search & filter work
- [ ] Export / import work
- [ ] Real-time updates via Socket.IO work
- [ ] Pino logs requests, responses, errors, user activity
- [ ] Global exception middleware logs and returns clean errors
- [ ] Mocha/Chai backend tests and Jest frontend tests pass with ≥ 80% coverage
- [ ] SonarQube Quality Gate passes
- [ ] Git history uses feature branches, PRs, and conventional commits
- [ ] App deployed (Render + Vercel) and README complete

## 11. Rules for the AI Agent

1. Work **one phase at a time**; stop and summarise at the end of each.
2. Follow Controller → Service → Repository layering; no DB calls in controllers.
3. Never commit secrets; use `.env` and keep `.env.example` updated.
4. Write tests **with** each feature, not at the end.
5. Never log passwords, tokens, or full auth headers.
6. Keep functions small and readable (this helps SonarQube).
7. If a requirement is ambiguous, ask instead of guessing.
