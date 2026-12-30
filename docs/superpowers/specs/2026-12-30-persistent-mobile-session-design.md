# Persistent Mobile Session — Design

**Date:** 2026-12-30
**Status:** Implemented, then revised by follow-up request

> **Revision (same day):** the single 365-day sliding JWT described below was
> replaced by a standard two-token session: the main/access token lasts **7
> days**, the refresh token lasts **7 days**, and `/api/auth/refresh` rotates
> both (sliding another week for active users). The offline boot, reconnect
> validation and explicit-logout fence in this document are unchanged. A user
> who does not open the app for more than 7 days must sign in again; explicit
> logout/revocation still ends the session immediately.

## Intent and why

MemoSpace disconnects mobile users roughly every hour: the session JWT lives for
one hour (`JWT_EXPIRES_IN=1h`), and the httpOnly cookie expires with it. When
the app is reopened after that, a request to `/api/users/me` returns `401`,
which clears the cached user and cached notes and sends the user to `/login`.
A mobile user without constant connectivity then cannot sign in or reach cached
notes.

The goal is simple: once a user signs in on the mobile app, they stay signed in
— across restarts and offline periods — until they explicitly log out (or the
account/session is revoked server-side).

## Goals

- A successful login/signup/OAuth/2FA login keeps the same session for 365 days.
- An active user's session slides forward automatically; there is no forced
  re-login while the app keeps being used.
- Opening the app while offline reuses the cached signed-in user immediately
  and shows cached notes without waiting for a failing network request.
- Explicit logout still ends the session everywhere, even if the logout request
  happened while offline.
- Logout, password/email change, account suspension/deletion, token revocation
  and 2FA changes continue to invalidate sessions immediately.
- No frontend JavaScript can read or store the session token; the httpOnly
  cookie remains the only credential.

## Non-goals

- No refresh-token architecture, new session table or migration.
- No "remember me" checkbox; all clients get the long-lived session (option 1
  applies to web and mobile alike).
- No change to the native shell or how the remote web app is loaded. The demo
  origin is plain HTTP and the remote app shell still cannot cold-start with
  zero connectivity; true offline launch needs HTTPS + the PWA service worker
  or a bundled web UI, which is a separate change.
- No new account-security center UI in this change.

## Constraints

- Never commit `.env`; document new/changed env values in `.env.example` and
  README. Local/demo `.env` is updated to run the change.
- `JWT_SECRET`, `JWT_EXPIRES_IN` and cookie options stay server-controlled;
  never log tokens or secrets.
- Keep the cookie's existing attributes: `httpOnly`, `sameSite: strict`,
  `path: /api`, and `secure` whenever production HTTPS is used.
- Existing API shapes and client auth flow remain compatible; no token is
  exposed in response bodies beyond what already exists for non-cookie clients.
- Follow the project test/lint/build gates before a PR; target `develop` from a
  `feat/*` branch and do not merge.

## Approaches

1. **Long-lived sliding session cookie — chosen.** Raise the session lifetime
   to 365 days, renew it on authenticated activity once more than half the
   lifetime has elapsed, and keep the existing httpOnly cookie + JWT
   revocation machinery. Add instant offline boot from the cached user and a
   local "logged out" fence for offline logout.
   - Trade-off: a stolen cookie is valid longer, mitigated by httpOnly,
     SameSite=strict, HTTPS in production, and server-side revocation checks on
     every request.
2. **Access token + refresh token.** Short access JWT plus a server-side refresh
   token that rotates automatically.
   - Strongest token hygiene, but needs a new storage model/endpoint/response
     interceptor and much more testing for a single-user productivity app.
3. **Mobile-only persistent session.** Same lifetime change, gated by a native
   app signal; web stays at one hour.
   - Keeps web behaviour unchanged, but adds conditional server behaviour and
     makes debugging sessions inconsistently time-bound.

## Design

### 1. Session lifetime

- Default `env.jwt.expiresIn` becomes `'365d'` (still overridable by
  `JWT_EXPIRES_IN`).
- Update local/demo `.env` to `JWT_EXPIRES_IN=365d`; add a documented
  `JWT_EXPIRES_IN=365d` example and note to `.env.example`.
- `setAuthCookie` already derives `maxAge` from the JWT `exp`; a 365-day JWT
  therefore produces a persistent (non-session) cookie that survives Capacitor
  WebView restarts. Existing cookie attributes stay unchanged.
- No schema migration: `user_sessions` already stores `jti`, `expires_at` and
  `revoked_at`; long-lived sessions use the same table.

### 2. Sliding renewal

- After authentication checks succeed in `authMiddleware`, compare the token's
  remaining lifetime with its original lifetime (`exp - now` vs
  `(exp - iat) / 2`).
- When at least half the lifetime has been consumed, issue a new access token
  for the same user with a fresh `jti` and fresh 365-day expiry:
  - atomically mark the old `user_sessions` row revoked and insert its `jti`
    into `revoked_tokens`, then create the new session row;
  - only one concurrent request may win the rotation (conditional update on
    `revoked_at IS NULL`); losers keep using the current valid cookie;
  - set the new cookie on the response and continue the current request.
- Renewal is opportunistic: if rotation fails, the current token remains valid
  until its normal expiry and the request must not fail.
- A rotated session replaces the old one; active session counts and session
  history do not gain duplicate active sessions.
- Logout, password reset/change, admin actions, suspension and token-version
  checks stay unchanged and are evaluated before any renewal.

### 3. Instant offline boot

- On app boot in `AuthContext`:
  - read the cached user snapshot from the existing offline store;
  - if the browser reports offline (`navigator.onLine === false`) and a cached
    user exists, apply that user's appearance, set the user and finish loading
    immediately — no `/users/me` request, no 15-second wait;
  - register an `online` listener to validate `/users/me` when connectivity
    returns. A real `401`/non-network rejection clears the cached user, offline
    notes and appearance and sends the user to login; a network error leaves
    the offline session intact.
  - when online at boot, keep the current `fetchMe()` validation path, with the
    existing network-error fallback to the cached user.
- Cached notes and queued sync keep using the existing offline store; no new
  note-cache format is introduced.

### 4. Explicit logout fence

- Manual logout remains the only normal way to end a session (server-side
  revocation can still end it too).
- If logout is requested online, existing behaviour runs: revoke the server
  session, clear the cookie, clear offline data and broadcast logout.
- If logout is requested while offline (or the logout request fails), the app
  cannot clear the httpOnly cookie. It records a local `logged-out` marker,
  clears offline data and sends the user to `/login`. On a future boot the
  marker prevents restoring the cached user or calling `/users/me`; when the
  network is available the app best-effort calls `/api/auth/logout` to
  revoke/clear the lingering cookie, then keeps the marker until the user signs
  in again.
- A successful login/signup/OAuth/2FA login clears the marker.

### 5. Verification

- Backend:
  - cookie has long `Max-Age`, remains httpOnly/strict/path-scoped;
  - fresh token does not rotate; token past half-life rotates once, old token
    is rejected/revoked, new token works, and active session count stays one;
  - concurrent rotation yields one winner;
  - logout, password change and token-version invalidation still end sessions;
  - rotation failure does not fail a request.
- Frontend:
  - offline boot with a cached user skips `/users/me` and renders immediately;
  - reconnect triggers validation; 401 clears user and offline data, network
    error preserves the offline session;
  - online boot still validates normally;
  - offline logout fence survives a remount and prevents auto-restore; login
    clears it.
- Run backend/frontend tests, lint, production frontend build, rebuild/redeploy
  local demo stack, and exercise login → close/reopen → offline/online behavior
  through the hosted app as far as this host allows (report any device-only
  check that could not be performed).

## Decisions left to the builder

- Exact helper names and unit-test seams for the renewal predicate and session
  rotation transaction.
- Whether the offline-boot reconnect listener lives in `AuthContext` or a small
  extracted hook, provided it has no duplicate listeners and cleans up on
  unmount.
- Whether to shorten the boot `/users/me` timeout for flaky-online devices;
  the baseline requirement is immediate cached boot when offline.
