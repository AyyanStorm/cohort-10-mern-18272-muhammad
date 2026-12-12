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

## Code quality (SonarQube)

`sonar-project.properties` analyses `backend/src` + `frontend/src`, treats
`backend/tests` and `frontend/src/__tests__` as test code, and reads both lcov
reports so coverage is attributed to the right files.

```bash
docker compose --profile quality up -d sonar-db sonarqube   # http://localhost:9000
SONAR_TOKEN=<token from My Account → Security> ./scripts/sonar-scan.sh
```

The script regenerates both coverage reports, then runs
`sonarsource/sonar-scanner-cli` against the server. For SonarCloud, also export
`SONAR_ORGANIZATION` and point `SONAR_HOST_URL` at `https://sonarcloud.io`.

The **Notes App Gate** (the project's default quality gate) fails when:

- coverage < 80%
- bugs > 0
- vulnerabilities > 0
- duplicated lines density > 3%

Latest analysis: gate *OK* — coverage 94.5%, bugs 0, vulnerabilities 0,
code smells 0, duplication 0.0%, reliability/security/maintainability ratings
A. The single security hotspot (multer's 2 MB upload cap in
`backend/src/middlewares/upload.js`) was reviewed and marked safe, since the cap
is the intentional design.

## Environment variables

Backend: `PORT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`DB_ALLOW_PUBLIC_KEY_RETRIEVAL`, `JWT_SECRET`, `JWT_EXPIRES_IN`,
`BCRYPT_ROUNDS`, `CLIENT_URL`, `LOG_LEVEL`.
Frontend: `VITE_API_URL`, `VITE_SOCKET_URL`.

`DB_ALLOW_PUBLIC_KEY_RETRIEVAL` exists because MySQL 8.4 authenticates with
`caching_sha2_password`; mysql2 refuses the RSA key exchange unless it is
enabled. It defaults to on outside production and is set explicitly for the
containerised backend, whose traffic stays on the private compose bridge.

Never commit `.env` files; keep `.env.example` in sync.

## Security notes

- **MySQL is bound to `127.0.0.1` only** in `docker-compose.yml`. Do not publish
  `3306` on `0.0.0.0`: Docker's published ports bypass `ufw`, so an exposed
  database is reachable from the internet regardless of firewall rules.
- Rotate the MySQL root and application passwords, and keep them out of Git
  (`.env` is ignored). Set a real `JWT_SECRET` in every deployed environment —
  the backend refuses to start in production without one.
- On 2026-12-11 this database was found with every table renamed `x_*` and a
  ransom note (`RECOVER_YOUR_DATA_info`) left behind. The data was recovered by
  renaming the tables back; no rows were lost. The exposure path was the
  publicly published `3306` port with the compose default password, which is why
  the port is now loopback-only and the passwords were rotated.
- If you inherit a database in this state: dump it first, rename the tables back,
  drop the note table, then rotate credentials and close the port.

