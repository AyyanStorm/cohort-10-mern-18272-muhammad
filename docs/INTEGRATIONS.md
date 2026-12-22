# Integrations framework (Phase 5.4)

MemoSpace ships a provider-agnostic integration framework with an encrypted OAuth token vault. **Providers remain blocked/disabled until real credentials exist**; no connection is faked.

## How it works

- Provider catalog: `backend/src/services/integrationService.js` (`INTEGRATION_PROVIDERS`).
- OAuth start: `POST /api/integrations/:provider/connect` returns `{ authUrl }` only when the provider's env credentials are present; otherwise `503 PROVIDER_NOT_CONFIGURED`.
- Callback: `GET /api/integrations/:provider/callback?code=…&state=…` validates the single-use hashed state (10 min), exchanges the code for tokens, and stores them encrypted.
- Token vault: AES-256-GCM (`encryptToken`/`decryptToken`) using `INTEGRATION_TOKEN_KEY` (falls back to `JWT_SECRET` when unset). Tokens are never returned by API responses.
- Connected accounts are per-user; users can only revoke their own connections.
- UI: **Workspace menu → Integrations** shows every provider with its status (`Needs credentials`, `Ready`, `Connected`) and the exact env variables required.

## Providers and required environment variables

Each OAuth provider needs `<PREFIX>_CLIENT_ID` and `<PREFIX>_CLIENT_SECRET`; webhook/API-key providers need `<PREFIX>_API_KEY`.

| Provider | Env prefix |
|---|---|
| Google Drive | `GOOGLE_DRIVE_` |
| Google Calendar | `GOOGLE_CALENDAR_` |
| Gmail | `GMAIL_` |
| Outlook | `OUTLOOK_` |
| OneDrive | `ONEDRIVE_` |
| Dropbox | `DROPBOX_` |
| Slack | `SLACK_` |
| Discord | `DISCORD_` |
| Microsoft Teams | `TEAMS_` |
| Zoom | `ZOOM_` |
| GitHub | `GITHUB_` |
| Zapier / Make / n8n | `ZAPIER_API_KEY`, `MAKE_API_KEY`, `N8N_API_KEY` |

Add credentials only to the gitignored `.env` (or deployment secret store). Never commit or paste them into chat/PRs.

## OAuth redirect URI

Register this redirect URI with the provider developer console:

```
<CLIENT_URL>/api/integrations/<provider-id>/callback
```

For example with the local demo: `http://169.58.108.61:8200/api/integrations/google_drive/callback`.

## Status

- Framework, token vault, OAuth state validation, provider catalog, UI status page and mock-tested flows are implemented.
- Live provider sync adapters (Drive/Calendar/Gmail/etc. operations beyond connection) stay blocked until provider apps/credentials are supplied and live-tested.
