# MemoSpace

[![CI](https://github.com/AyyanStorm/cohort-10-mern-18272-muhammad/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/AyyanStorm/cohort-10-mern-18272-muhammad/actions/workflows/ci.yml)

MemoSpace is a full-stack notes application: private rich-text notes per user, search,
import/export and real-time updates.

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

## Backups

`scripts/backup-mysql.sh` runs `mysqldump --single-transaction --routines --triggers`
against the application database, gzips the output to
`backups/mysql-YYYYMMDD-HHMMSS.sql.gz`, and deletes dumps older than
`BACKUP_RETENTION_DAYS` (default `14`). Credentials are read from the
environment (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`); nothing
is hardcoded, and the password reaches `mysqldump` via `MYSQL_PWD` so it does not
show up in `ps`.

The `backup` compose service runs the script daily at `BACKUP_HOUR_UTC`
(default `2` = 02:00 UTC) and mounts `./backups` into the container. It is part
of the `app` profile (`docker compose --profile app up -d --build` starts it) and
can also be run on its own:

```bash
docker compose --profile backup up -d backup              # daily scheduler
docker compose --profile backup run --rm --entrypoint /usr/local/bin/backup-mysql.sh backup  # one dump now
```

`BACKUP_RUN_ON_START=true` makes the scheduler take a dump immediately on start
before waiting for the next 02:00 UTC. `./backups` is gitignored — dumps contain
every note and user row and must never be committed. Dumps are written `0600`
by the container's user, so `BACKUP_UID`/`BACKUP_GID` (default `1000`) must match
the host user that should be able to read them (`id -u` / `id -g`).

To run the script directly on the host (needs a MySQL client):

```bash
DB_HOST=127.0.0.1 \
DB_NAME="$(grep -m1 '^MYSQL_DATABASE=' .env | cut -d= -f2-)" \
DB_USER="$(grep -m1 '^MYSQL_USER=' .env | cut -d= -f2-)" \
DB_PASSWORD="$(grep -m1 '^MYSQL_PASSWORD=' .env | cut -d= -f2-)" \
./scripts/backup-mysql.sh
```

(Read the variables out of `.env` with `grep` rather than `source`-ing the file:
`MAIL_FROM=Notes <no-reply@notes.local>` contains spaces, so `. ./.env` fails in bash.)

### Restore

Stop the backend first so it cannot write while the tables are being replaced:

```bash
docker compose --profile app stop backend
```

Restore the dump into the application database with the exact command below
(the dump has `DROP TABLE IF EXISTS` + `CREATE TABLE` for every table, so it
replaces the current schema and data for `notes_app`):

```bash
MYSQL_ROOT_PASSWORD="$(grep -m1 '^MYSQL_ROOT_PASSWORD=' .env | cut -d= -f2-)"
gunzip -c backups/mysql-YYYYMMDD-HHMMSS.sql.gz | docker exec -i notes-db mysql -u root -p"$MYSQL_ROOT_PASSWORD" notes_app
```

`MYSQL_ROOT_PASSWORD` is read from `.env` with `grep` (do not `source .env` — it
contains `MAIL_FROM=Notes <no-reply@notes.local>`, which bash parses as a
redirection). With a MySQL
client installed on the host instead of Docker:

```bash
gunzip -c backups/mysql-YYYYMMDD-HHMMSS.sql.gz | mysql -h 127.0.0.1 -P 3306 -u root -p notes_app
```

Then bring the backend back and confirm it is healthy:

```bash
docker compose --profile app start backend
curl -s http://localhost:8100/health
```

Restoring an *older* dump after new migrations have run leaves the schema at the
dump's version; run `docker compose exec -T backend npm run migrate` afterwards
only if the dump predates the current migrations.

## Environment variables

Backend: `PORT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`DB_ALLOW_PUBLIC_KEY_RETRIEVAL`, `JWT_SECRET`, `JWT_EXPIRES_IN`,
`BCRYPT_ROUNDS`, `CLIENT_URL`, `LOG_LEVEL`, `AI_ENABLED`,
`AI_PROVIDER_API_KEY`, `AI_API_BASE_URL`, `AI_MODEL`, `AI_TIMEOUT_MS`,
`UPLOAD_DIR`, `SMTP_URL`, `MAIL_FROM`, `PASSWORD_RESET_TTL_MINUTES`.
Frontend: `VITE_API_URL`, `VITE_SOCKET_URL`.

`DB_ALLOW_PUBLIC_KEY_RETRIEVAL` exists because MySQL 8.4 authenticates with
`caching_sha2_password`; mysql2 refuses the RSA key exchange unless it is
enabled. It defaults to on outside production and is set explicitly for the
containerised backend, whose traffic stays on the private compose bridge.

Never commit `.env` files; keep `.env.example` in sync.

## Email delivery (SMTP)

Password-reset emails are sent by `backend/src/services/mailer.js` through
nodemailer using `SMTP_URL`; `MAIL_FROM` is the sender shown to users. When
`SMTP_URL` is empty the mailer logs the reset link instead of sending it (the
default for local dev), and a mail outage never turns "forgot password" into a
500.

### Resend (free tier)

1. Create an account at https://resend.com and create a **send-only** API key.
2. Put the key only in the gitignored `.env` (never in a commit or PR):

   ```dotenv
   SMTP_URL=smtps://resend:<RESEND_API_KEY>@smtp.resend.com:465
   MAIL_FROM=Notes <onboarding@resend.dev>
   ```

   `resend` is the fixed SMTP username and the API key is the password
   (`smtps://` uses TLS on port 465; `smtp://...:587` also works with STARTTLS).
3. Recreate the backend so it reads the new values:
   `docker compose --profile app up -d backend`.
4. Verify auth/sending from inside the container, e.g. `transport.verify()`
   with nodemailer. Successful sends return a `250 ... id <uuid>` response.

**Free-tier restriction:** until a domain is verified at
https://resend.com/domains, Resend only delivers to the account owner's own
email address; other recipients get `550 You can only send testing emails to
your own email address`. To email real users, add a domain in Resend (SPF/DKIM
DNS records), then set `MAIL_FROM` to an address on that domain and recreate
the backend.

Other free relays (Mailtrap Sandbox, Brevo, Mailjet, Elastic Email) work the
same way — put their SMTP URL in `SMTP_URL` and a matching sender in
`MAIL_FROM`. `.env.example` documents the placeholders; credentials belong only
in `.env`.

## AI suggestions

When a note is created or its body changes, the API queues an `ai.tag` job
(only if `AI_ENABLED=true` **and** the owner has "AI suggestions" switched on in
Settings). A polling worker claims the job, converts the body to plain text, and
asks an OpenAI-compatible endpoint for a JSON suggestion:

```json
{ "title": "…", "tags": ["lowercase", "hyphenated-ok"], "folder": "Work" }
```

Suggestions are stored on the note (`ai_title`, `ai_tags`,
`ai_folder_suggestion`, `ai_status`) and never applied automatically. The editor
shows them as chips; accepting copies the chosen tags into `note_tags` and the
chosen folder into `folder_id`, creating the folder if needed. The user's own
title, tags and folder are never overwritten.

- `GET /api/notes/:id` → adds `aiSuggestions: { title, tags, folder, status }`
- `POST /api/notes/:id/ai/accept` → `{ tags?: string[], folder?: string }`
- `POST /api/notes/:id/ai/dismiss` → clears the suggestions
- `PATCH /api/users/me` → `{ aiSuggestionsEnabled: boolean }`

Invalid JSON from the provider is retried once, then the note is marked
`failed`. Notes under 30 characters of plain text are skipped without a call.
The API key is read from the environment on each call and is never logged.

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

