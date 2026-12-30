# Persistent Mobile Session Implementation Plan

> **Revision note:** the implementation now uses a 7-day access token plus a
> 7-day rotating `refresh_token` cookie and `/api/auth/refresh`, instead of the
> 365-day sliding single token described in the task steps below. Offline boot,
> reconnect validation and the explicit-logout fence remain as planned.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep mobile users signed in across restarts and offline periods until explicit logout, while preserving immediate server-side revocation and offline access to cached notes.

**Architecture:** Raise the server session JWT/cookie lifetime to 365 days and opportunistically rotate it with a fresh 365-day token once half its lifetime has elapsed. On the client, restore the cached user immediately when offline, revalidate on reconnect, and keep an explicit-logout fence for logouts that happened while offline.

**Tech Stack:** Node 22, Express 5, Knex/MySQL, jsonwebtoken, Mocha/Supertest; React 19, Axios, Jest/Testing Library, existing offline store.

**Spec:** `docs/superpowers/specs/2026-12-30-persistent-mobile-session-design.md`

## Global Constraints

- Session cookie remains `httpOnly`, `sameSite: strict`, `path: /api`, and `secure` in production HTTPS; never expose the token to frontend JavaScript or logs.
- `JWT_EXPIRES_IN` defaults to `365d`; keep it env-overridable and document it without committing `.env`.
- No new database migration or refresh-token endpoint; reuse `user_sessions`, `revoked_tokens`, `tokenRepository` and `sessionRepository`.
- Keep the `Authorization: Bearer` API fallback working; do not rotate/revoke bearer tokens without returning a new credential.
- All existing auth methods (password, signup, 2FA, Supabase OAuth) keep working; logout, password/email change, suspension, deletion, and token-version checks remain immediate.
- Never commit on `develop` or `main`; this work stays on `feat/persistent-mobile-session` until PR review.
- Verify with backend tests/lint, frontend tests/lint/build, and report any device-only check that cannot be run here.

## Review Focus

- A Capacitor WebView restart must keep the login cookie: assert `Max-Age` is long (non-session cookie) rather than relying on app memory.
- Offline logout must not silently log back in when the network returns and the lingering httpOnly cookie is still present.
- A near-expiry `Authorization: Bearer` token must keep working without being rotated/revoked into a 401.
- Concurrent rotation attempts for the same old `jti` must produce exactly one new active session.
- Rotation failure (for example a missing legacy `user_sessions` row) must never fail the current authenticated request.
- Pressing logout while a reconnect validation is in flight must not let the validation restore the user.

---

## File Structure

- `backend/src/config/env.js` — long default session lifetime.
- `backend/src/utils/sessionPolicy.js` — pure renewal eligibility predicate.
- `backend/src/repositories/sessionRepository.js` — atomic session rotation.
- `backend/src/middlewares/auth.js` — cookie-only opportunistic renewal.
- `backend/tests/unit/utils/sessionPolicy.test.js` — renewal predicate tests.
- `backend/tests/integration/auth-cookie.test.js` — persistent cookie attributes test.
- `backend/tests/integration/auth-session-renewal.test.js` — rotation behavior tests.
- `.env.example` — documented `JWT_EXPIRES_IN=365d`.
- `README.md` — one-line session lifetime note.
- `frontend/src/utils/offlineStore.js` — logout fence helpers.
- `frontend/src/api/auth.js` — optional Axios config/timeout for logout.
- `frontend/src/context/AuthContext.jsx` — offline boot, reconnect validation, logout fence.
- `frontend/src/__tests__/AuthContext.test.jsx` — offline/reconnect/logout-fence tests.

### Task 1: Long-lived session lifetime and renewal predicate

**Files:**
- Modify: `backend/src/config/env.js`
- Create: `backend/src/utils/sessionPolicy.js`
- Modify: `.env.example`
- Modify: `README.md`
- Test: `backend/tests/unit/utils/sessionPolicy.test.js`
- Test: `backend/tests/integration/auth-cookie.test.js`

**Interfaces:**
- Produces: `shouldRenewSession({ iat, exp }, nowSeconds = Math.floor(Date.now() / 1000)): boolean` from `backend/src/utils/sessionPolicy.js`. Returns true when `exp` and `iat` exist, `exp > iat`, and `exp - nowSeconds < (exp - iat) / 2`.
- Produces: `env.jwt.expiresIn` default `'365d'`, still overridable by `JWT_EXPIRES_IN`.

- [ ] **Step 1: Write the failing unit test** in `backend/tests/unit/utils/sessionPolicy.test.js`:

```js
import { expect } from 'chai';
import { shouldRenewSession } from '../../../src/utils/sessionPolicy.js';

describe('shouldRenewSession', () => {
  const now = 1_000_000;

  it('does not renew a fresh token', () => {
    expect(shouldRenewSession({ iat: now, exp: now + 1000 }, now + 100)).to.equal(false);
  });

  it('renews after half the lifetime has elapsed', () => {
    expect(shouldRenewSession({ iat: now, exp: now + 1000 }, now + 501)).to.equal(true);
  });

  it('does not renew a token at exactly half-life', () => {
    expect(shouldRenewSession({ iat: now, exp: now + 1000 }, now + 500)).to.equal(false);
  });

  it('rejects malformed lifetimes', () => {
    expect(shouldRenewSession({}, now)).to.equal(false);
    expect(shouldRenewSession({ iat: now, exp: now }, now)).to.equal(false);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**:
  `cd backend && BCRYPT_ROUNDS=4 NODE_ENV=test DB_NAME=notes_app_test LOG_LEVEL=silent npx mocha --config .mocharc.json tests/unit/utils/sessionPolicy.test.js`
  Expected: FAIL because `sessionPolicy.js` does not exist.

- [ ] **Step 3: Implement** `backend/src/utils/sessionPolicy.js` with the exported `shouldRenewSession({ iat, exp }, nowSeconds = Math.floor(Date.now() / 1000))` predicate exactly as described in Interfaces. Change `backend/src/config/env.js` `expiresIn` fallback from `'1h'` to `'365d'`.

- [ ] **Step 4: Add the persistent-cookie integration test** to `backend/tests/integration/auth-cookie.test.js`:

```js
it('issues a persistent cookie lasting at least 300 days', async function () {
  const response = await agent.post('/api/auth/signup').send(USER);
  const cookie = parseCookie(response.headers['set-cookie']);
  expect(cookie).to.not.equal(null);
  const maxAge = cookie.attributes.find((attribute) => attribute.startsWith('max-age='));
  expect(maxAge, 'cookie must have Max-Age').to.be.a('string');
  expect(Number(maxAge.split('=')[1])).to.be.greaterThan(300 * 24 * 60 * 60);
});
```

- [ ] **Step 5: Run both test files and watch them pass**:
  `cd backend && BCRYPT_ROUNDS=4 NODE_ENV=test DB_NAME=notes_app_test LOG_LEVEL=silent npx mocha --config .mocharc.json tests/unit/utils/sessionPolicy.test.js tests/integration/auth-cookie.test.js`
  Expected: all tests pass.

- [ ] **Step 6: Document the env value** — add this comment and line near `JWT_SECRET` in `.env.example`:

```dotenv
# Session lifetime. 365d keeps a signed-in user active until explicit logout;
# sessions slide forward once half of this lifetime has elapsed.
JWT_EXPIRES_IN=365d
```

Add a sentence to `README.md` under Environment variables: `JWT_EXPIRES_IN` defaults to `365d`; active sessions renew after half their lifetime, while logout/revocation remains immediate.

- [ ] **Step 7: Run backend lint and commit**:
  `cd backend && npm run lint && git add src/config/env.js src/utils/sessionPolicy.js tests/unit/utils/sessionPolicy.test.js tests/integration/auth-cookie.test.js ../.env.example ../README.md && git commit -m "add long-lived session policy"`

---

### Task 2: Sliding session rotation on the backend

**Files:**
- Modify: `backend/src/repositories/sessionRepository.js`
- Modify: `backend/src/middlewares/auth.js`
- Test: `backend/tests/integration/auth-session-renewal.test.js`

**Interfaces:**
- Consumes: `shouldRenewSession` from Task 1; existing `signAccessToken(account)`, `setAuthCookie(res, token)`, `sessionRepository.create`, `user_sessions`, `revoked_tokens`.
- Produces: `sessionRepository.rotate({ userId, oldJti, oldExpiresAt, newJti, newExpiresAt }): Promise<boolean>` — atomically marks `user_sessions` row `oldJti` revoked only if it is still active, inserts `oldJti` into `revoked_tokens` with `oldExpiresAt`, inserts the new session row, and returns `true` only for the winning rotation caller; concurrent callers get `false`.

- [ ] **Step 1: Write the failing integration test** in `backend/tests/integration/auth-session-renewal.test.js` covering:
  1. a fresh signup session cookie does not send a replacement cookie on `GET /api/users/me`;
  2. a cookie-authenticated JWT with 4-hour `iat`/`exp` where 3 hours have elapsed rotates once — response sets a new cookie, old token returns `401`, new token returns `200`, and `sessionRepository.countActiveForUser(userId)` is `1`;
  3. two direct `sessionRepository.rotate` calls with the same `oldJti` return `true` then `false` and leave one active session;
  4. a near-expiry bearer token (sent only as `Authorization: Bearer ...`) returns `200`, sets no cookie, and the same bearer token still returns `200` on a second request;
  5. a near-expiry cookie token with no matching `user_sessions` row returns `200` with no replacement cookie (rotation failure is non-fatal).

  Build near-expiry tokens with `jwt.sign` from `jsonwebtoken` using `env.jwt.secret`, payload `{ sub, email, jti, ver: 0, iat, exp }`, and `{ issuer: 'notes-api' }`. Create the test user via `/api/auth/signup`, then remove the signup-created session rows and insert only the session row for the manual `jti` before the rotation assertion. Parse `set-cookie` with the same helper shape used in `auth-cookie.test.js`.

- [ ] **Step 2: Run it and watch it fail**:
  `cd backend && BCRYPT_ROUNDS=4 NODE_ENV=test DB_NAME=notes_app_test LOG_LEVEL=silent npx mocha --config .mocharc.json tests/integration/auth-session-renewal.test.js`
  Expected: FAIL on rotation/missing `rotate` behavior.

- [ ] **Step 3: Implement `sessionRepository.rotate`** in `backend/src/repositories/sessionRepository.js` using a Knex transaction:
  `UPDATE user_sessions SET revoked_at = NOW() WHERE jti = oldJti AND user_id = userId AND revoked_at IS NULL`; if the affected row count is `0`, return `false`; insert `{ jti: oldJti, user_id: userId, expires_at: oldExpiresAt }` into `revoked_tokens` (`onConflict('jti').ignore()`), insert `{ user_id: userId, jti: newJti, expires_at: newExpiresAt }` into `user_sessions`, return `true`.

- [ ] **Step 4: Wire renewal in `backend/src/middlewares/auth.js`**:
  - Remember whether the token came from `req.cookies?.token` (`cookieToken`).
  - After the existing token/revocation/account/status/suspension checks and after `req.user` is built, only when `cookieToken` is present and `shouldRenewSession(payload)` is true, call `signAccessToken(account)` and `sessionRepository.rotate(...)`.
  - Only if `rotate` returns `true`, call `setAuthCookie(res, signed.token)`, update `req.token`, `req.user.jti` and `req.user.exp` to the new values.
  - Wrap rotation in `try/catch` so DB/rotation failures never fail the request; do not log the token. Keep bearer requests untouched.

- [ ] **Step 5: Run the integration test and existing auth cookie tests**:
  `cd backend && BCRYPT_ROUNDS=4 NODE_ENV=test DB_NAME=notes_app_test LOG_LEVEL=silent npx mocha --config .mocharc.json tests/integration/auth-session-renewal.test.js tests/integration/auth-cookie.test.js tests/integration/auth.test.js`
  Expected: all pass.

- [ ] **Step 6: Run backend lint and commit**:
  `cd backend && npm run lint && git add src/repositories/sessionRepository.js src/middlewares/auth.js tests/integration/auth-session-renewal.test.js && git commit -m "rotate long-lived sessions after half lifetime"`

---

### Task 3: Offline boot, reconnect validation, and explicit logout fence

**Files:**
- Modify: `frontend/src/utils/offlineStore.js`
- Modify: `frontend/src/api/auth.js`
- Modify: `frontend/src/context/AuthContext.jsx`
- Test: `frontend/src/__tests__/AuthContext.test.jsx`

**Interfaces:**
- Produces in `offlineStore.js`: `markExplicitLogout(): void`, `clearExplicitLogout(): void`, `isExplicitlyLoggedOut(): boolean`. Use a storage key outside the existing `memospace.offline.v1.` prefix so `clearOfflineData()` does not erase the fence.
- Produces in `api/auth.js`: `logoutRequest(config = {})` merges optional Axios config (for example `{ timeout: 4000 }`) with `{ withCredentials: true }`.
- Consumes: `getCachedUser`, `cacheUser`, `clearOfflineData`, `applyAppearanceForUser`, `resetAppearance`, `fetchMe`, `isNetworkError`.

- [ ] **Step 1: Write failing frontend tests** in `frontend/src/__tests__/AuthContext.test.jsx` for:
  1. offline boot: cache a user, set `navigator.onLine` to `false`, render AuthProvider — user is shown, loading becomes `false` immediately, and `fetchMe` is not called;
  2. reconnect: after offline boot, make `fetchMe` resolve an updated user and dispatch `window.dispatchEvent(new Event('online'))` — user updates and `fetchMe` is called;
  3. reconnect `401`: after offline boot, make `fetchMe` reject `{ response: { status: 401 } }`, dispatch `online` — user becomes none and `getCachedUser()` is null;
  4. offline logout fence: with a cached user and `logoutRequest` rejecting a network error, click logout — user is none, `isExplicitlyLoggedOut()` is true; tear down and render a new AuthProvider — it does not call `fetchMe` for the cached user and remains logged out; then a successful `loginRequest` clears the fence;
  5. online logout success clears the fence: with `logoutRequest` resolving, logging out leaves `isExplicitlyLoggedOut()` false;
  6. logout during reconnect validation: start offline with a cached user, dispatch `online` with a deferred `fetchMe` promise, click logout while it is pending, then resolve `fetchMe` — the user stays none and the fence stays set.

  Restore `navigator.onLine` in `afterEach` and keep the existing BroadcastChannel mock/cleanup intact.

- [ ] **Step 2: Run them and watch them fail**:
  `cd frontend && CI=true npx jest src/__tests__/AuthContext.test.jsx --watchAll=false`
  Expected: FAIL because offline boot/logout fence behavior does not exist yet.

- [ ] **Step 3: Implement the offline store fence** in `frontend/src/utils/offlineStore.js` using a key such as `memospace.session.loggedOut.v1`; export `markExplicitLogout`, `clearExplicitLogout`, `isExplicitlyLoggedOut`.

- [ ] **Step 4: Update `logoutRequest`** in `frontend/src/api/auth.js` to accept optional config:
  `export async function logoutRequest(config = {}) { await apiClient.post('/auth/logout', {}, { ...config, withCredentials: true }); }`.

- [ ] **Step 5: Update `frontend/src/context/AuthContext.jsx`**:
  - In the boot effect, first read `isExplicitlyLoggedOut()`. If true, clear offline data/appearance, do not call `fetchMe`; if online (`navigator.onLine !== false`), best-effort `await logoutRequest({ timeout: 4000 }).catch(() => {})` before finishing loading; keep the fence set.
  - Otherwise read `getCachedUser()`. If offline (`navigator.onLine === false`) and a cached user exists, apply its appearance, set the user and finish loading without calling `fetchMe`.
  - Keep the existing online `fetchMe()` path and network-error fallback to a cached user; a real 401/non-network error clears offline data and appearance as today.
  - Add an `online` event listener (with cleanup) that, when a cached user exists and the user is not explicitly logged out, calls `fetchMe()`; on success cache/update the user, on non-network error clear offline data/appearance and set user null, and on network error leave the offline user intact. Guard async validation with a session-generation ref so a logout that happens while validation is in flight cannot restore the user.
  - In `rememberSignedInUser`, call `clearExplicitLogout()` so every successful login path (password, signup, 2FA, Supabase) clears the fence.
  - In `logout`, attempt `logoutRequest()`; on success clear the fence, on failure call `markExplicitLogout()`. Always clear user/offline data/appearance and broadcast logout. Also mark the fence when receiving another tab's logout broadcast.

- [ ] **Step 6: Run the AuthContext and offline tests**:
  `cd frontend && CI=true npx jest src/__tests__/AuthContext.test.jsx src/__tests__/offlineNotes.test.jsx src/__tests__/ProtectedRoute.test.jsx --watchAll=false`
  Expected: all pass.

- [ ] **Step 7: Run frontend lint and commit**:
  `cd frontend && npm run lint && git add src/utils/offlineStore.js src/api/auth.js src/context/AuthContext.jsx src/__tests__/AuthContext.test.jsx && git commit -m "keep mobile sessions alive offline until logout"`

---

## Closing Verification

- [ ] Run full backend tests: `cd backend && BCRYPT_ROUNDS=4 NODE_ENV=test DB_NAME=notes_app_test LOG_LEVEL=silent npm test` — all suites pass.
- [ ] Run backend lint: `cd backend && npm run lint` — exit 0.
- [ ] Run full frontend tests: `cd frontend && CI=true npm test -- --watchAll=false` — all suites pass.
- [ ] Run frontend lint and build: `cd frontend && npm run lint && npm run build` — exit 0.
- [ ] Update local (gitignored) `.env` `JWT_EXPIRES_IN=365d`, rebuild/redeploy the local demo backend and frontend containers, and confirm `GET /api/users/me` keeps working with the long-lived cookie. Never copy the changed `.env` into a commit or PR.
- [ ] Verify through the hosted demo (or browser automation if available) that a login cookie has a long Max-Age and survives reload; report clearly that physical-device offline/restart verification could not be performed on this host if no device/emulator is available.
- [ ] Open one PR to `develop` from `feat/persistent-mobile-session` with evidence; do not merge it.
