# MemoSpace Public API (v1)

Base URL: `<api-origin>/api/v1`

## Authentication

Create a scoped API key in **Developer → API keys**. The key is shown once and stored as a SHA-256 hash only.

Send the key with either header:

```
X-API-Key: msk_...
Authorization: Bearer msk_...
```

Scopes: `profile:read`, `notes:read`, `notes:write`, `tasks:read`, `tasks:write`.

Requests are limited to 120 requests per minute per key. Revoked/expired keys receive `401`.

## Endpoints

| Method | Path | Scope | Description |
|---|---|---|---|
| GET | `/` | public | API metadata |
| GET | `/me` | profile:read | Key owner profile |
| GET | `/notes` | notes:read | List notes (`page`, `limit`, `search`, `sort`, `folder`, `tagId`) |
| POST | `/notes` | notes:write | Create a note (`title`, `content`, `folder`, `pinned`, `favorite`) |
| GET | `/notes/:id` | notes:read | Read a note |
| PUT | `/notes/:id` | notes:write | Update a note |
| DELETE | `/notes/:id` | notes:write | Move a note to trash |
| GET | `/tasks` | tasks:read | List tasks |
| POST | `/tasks` | tasks:write | Create a task (`title`, `description`, `priority`, `due_date`, …) |
| GET | `/tasks/:id` | tasks:read | Read a task |
| PUT | `/tasks/:id` | tasks:write | Update a task |
| DELETE | `/tasks/:id` | tasks:write | Delete a task |

Responses use `{ "success": true, "data": … }` and errors use `{ "success": false, "error": { "code", "message" } }`.

Example:

```bash
curl -H "X-API-Key: $MEMOSPACE_API_KEY" \
  "http://localhost:8100/api/v1/notes?limit=10"
```

## Webhooks

Manage subscriptions in **Developer → Webhooks** or via `/api/developer/webhooks` (session auth).

Events: `note.created`, `note.updated`, `note.deleted`, `task.created`, `task.updated`, `task.deleted`.

Each subscription has a signing secret (`whsec_...`, returned when created/rotated). Every delivery sends:

- `X-MemoSpace-Event`: event name
- `X-MemoSpace-Delivery`: delivery id
- `X-MemoSpace-Signature`: `t=<unix seconds>,v1=<hex HMAC-SHA256>`

The signed payload is `${t}.${rawBody}`. Verify with the subscription secret and reject timestamps older than 5 minutes. Failed deliveries retry with exponential backoff up to 4 attempts; delivery logs are available per subscription.

Private/localhost receiver URLs are rejected. Webhook receivers must be reachable on the public internet.
