# Hybrid Mobile App Implementation Plan (Corrected)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not implement until the spec/plan is approved; when approved, work only on a `feat/*` branch and open one PR to `develop`.
>
> This is the corrected revision. The list of corrections is at the end of the file ("Corrections applied").

**Goal:** Wrap MemoSpace's existing React web app in a Capacitor 9 Android shell so changes to the web app reflect in the mobile app while developing (Vite hot reload) and after deploying (version-check auto-reload), with native back/status-bar/splash/OAuth polish and no backend schema/API changes.

**Architecture:** Capacitor live/remote shell: `server.url` points at the deployed MemoSpace origin (`CAPACITOR_APP_URL`, **required, no hardcoded default**) or at Vite (`CAPACITOR_SERVER_URL`, `:5173`) during development. The WebView loads the same-origin hosted app, so `/api`, cookies, Socket.IO, 2FA, offline store and appearance keep working unchanged. A `/version.txt` watcher reloads once when the deployed build changes. If the remote origin is unreachable, Capacitor shows a bundled `offline.html` (`server.errorPath`) instead of a blank screen. Native-only code is lazily loaded and no-ops on web.

**Important dependency:** the APK only displays what the hosted origin serves. The hosted web build must contain the native-shell code (Tasks 2, 3, 6) **before** the APK can behave natively. Deploy the branch build to the target origin before Task 8.

**Tech Stack:** React 19 + Vite 8 (existing `frontend/`), Capacitor 8.7.2 (`core`, `cli`, `android`), Capacitor plugins (`app` 8.1.3, `status-bar` 8.0.5, `splash-screen` 8.0.3, `browser` 8.0.6), `@capacitor/assets` 4.0.0, Jest 30 + React Testing Library, Playwright (available globally), Android Gradle project. (Capacitor 9.x requires Node >=24; 8.7.2 is pinned for the repo's Node 22 toolchain/CI.)

**Spec:** `docs/superpowers/specs/2026-12-24-hybrid-mobile-app-design.md`

## Global Constraints

- Never commit or push on `develop` or `main`; branch `feat/hybrid-mobile-app` is already cut from `origin/develop`. Do not merge the PR; report its link.
- No backend migrations/API changes. Never trust client-supplied user IDs; never hardcode credentials or secrets. Only public, non-secret URLs go into config; local values stay in gitignored `.env`. **Do not commit a real server IP/domain in source or tests** (use `https://notes.example.com` or `http://192.0.2.10:8200` in tests; real values live only in the local `.env`).
- Keep MemoSpace's existing dark palette and responsive rules; mobile bottom nav stays mobile-only; desktop sidebar unchanged.
- Existing verification commands must stay green: `npm --prefix backend test`, `npm --prefix backend run lint`, `npm --prefix frontend test`, `npm --prefix frontend run lint`, `npm --prefix frontend run build`.
- Playwright/global binary needs `LD_LIBRARY_PATH=<scratch>/pwlibs/root/usr/lib/x86_64-linux-gnu`.
- Do not claim Android build/emulator verification on this host until JDK 21 + Android SDK are installed; web/build verification can run now. Confirm exact toolchain requirements with `npx cap doctor` and the generated `frontend/android/variables.gradle` (do not assume SDK/platform numbers).
- **Transport security:** login credentials and cookies must not travel over plain HTTP to a public address. HTTP is allowed only for emulator/LAN dev URLs. The deployed origin used by a real device should be HTTPS (a domain with TLS). If the demo origin is HTTP, treat it as temporary and state this in the PR.

## Review Focus (failure modes to cover)

- **Remote app unreachable at launch:** `server.errorPath` points to a bundled `offline.html` (Task 1). The app must never show a blank WebView; verify by launching in airplane mode (Task 8).
- **Version check failure or loop:** `/version.txt` 404, network error, empty text, **an HTML response (SPA fallback returning `index.html` with status 200)**, or repeated resume events must never reload in a loop; reload only when a valid, non-empty value differs from the boot value and only once per change.
- **Stale cached build:** the PWA service worker and nginx must never cache `/version.txt` or `index.html`, otherwise a reload can show the old build (Task 2).
- **Concurrent foreground events:** app resume + visibilitychange firing together must de-duplicate in-flight checks.
- **Android back button:** open modal, bottom-nav sheet or sidebar closes first; otherwise history back; only `exitApp` at root with no history. Every overlay in `OVERLAY_SELECTOR` must actually close on Escape (verified in Task 3). Malformed deep-link URLs are ignored.
- **Native vs web OAuth:** non-native flow stays `window.location.assign`; native uses system browser + `memospace://auth/callback` and returns to `/auth/callback` with the existing PKCE verifier; cancelled/error callbacks surface the existing AuthCallback message.
- **Cleartext/HTTP:** cleartext is only for HTTP dev URLs (and a temporary HTTP demo); production/store URL must be HTTPS. URL validation rejects non-http(s) schemes. Cookie `Secure` flags must match the transport (a `Secure` cookie is not stored over `http://`).
- **Safe areas/keyboard/status bar:** notch/gesture-bar insets and keyboard resize do not clip the bottom nav or editor; on Android 15+ the status bar is edge-to-edge and cannot be colored natively, so the page itself must paint behind it; desktop layout is unchanged.

---

### Task 1: Mobile config resolver, offline fallback page and Capacitor dependencies

**Files:**
- Create: `frontend/src/utils/mobileConfig.js`
- Create: `frontend/src/__tests__/mobileConfig.test.js`
- Create: `frontend/capacitor.config.js`
- Create: `frontend/public/offline.html` (self-contained: inline CSS, no external requests, dark `#111315` background, MemoSpace name, message "Can't reach MemoSpace. Check your connection, then close and reopen the app.")
- Modify: `frontend/package.json` (scripts/dependencies; install exact packages with npm)

**Interfaces:**
- `MOBILE_APP_ID = 'com.memospace.app'`, `MOBILE_APP_NAME = 'MemoSpace'`
- `resolveMobileConfig(env = process.env) -> { appId, appName, webDir: 'dist', server?: { url, cleartext, errorPath: 'offline.html' } }`

- [ ] Write failing tests in `frontend/src/__tests__/mobileConfig.test.js`:

```js
import { MOBILE_APP_ID, MOBILE_APP_NAME, resolveMobileConfig } from '../utils/mobileConfig.js';

test('returns base config without a server block when no URL is set', () => {
  expect(resolveMobileConfig({})).toMatchObject({
    appId: MOBILE_APP_ID,
    appName: MOBILE_APP_NAME,
    webDir: 'dist',
  });
  expect(resolveMobileConfig({}).server).toBeUndefined();
});

test('uses CAPACITOR_SERVER_URL before CAPACITOR_APP_URL and strips one trailing slash', () => {
  const config = resolveMobileConfig({
    CAPACITOR_SERVER_URL: 'http://10.0.2.2:5173/',
    CAPACITOR_APP_URL: 'http://192.0.2.10:8200',
  });
  expect(config.server).toEqual({
    url: 'http://10.0.2.2:5173',
    cleartext: true,
    errorPath: 'offline.html',
  });
});

test('marks https live URLs as non-cleartext', () => {
  const config = resolveMobileConfig({ CAPACITOR_APP_URL: 'https://notes.example.com/' });
  expect(config.server).toEqual({
    url: 'https://notes.example.com',
    cleartext: false,
    errorPath: 'offline.html',
  });
});

test('rejects non-http(s) URLs so bad env cannot silently produce a broken shell', () => {
  expect(() => resolveMobileConfig({ CAPACITOR_APP_URL: 'javascript:alert(1)' })).toThrow(
    /Invalid Capacitor URL/,
  );
  expect(() => resolveMobileConfig({ CAPACITOR_SERVER_URL: 'file:///tmp/index.html' })).toThrow(
    /Invalid Capacitor URL/,
  );
});
```

- [ ] Run targeted test (expect failure): `npm --prefix frontend test -- --runInBand --watchAll=false src/__tests__/mobileConfig.test.js`.
- [ ] Implement `frontend/src/utils/mobileConfig.js`:
  - read `CAPACITOR_SERVER_URL || CAPACITOR_APP_URL`; trim; if empty return base object only (no `server`; the `mobile.mjs` commands in Task 5 refuse to sync without a URL so a shell with no backend can never be built by accident);
  - validate `/^https?:\/\//i` and `new URL` parse; throw `new Error('Invalid Capacitor URL: expected http:// or https://')` otherwise;
  - strip a trailing `/`; set `server.cleartext = url.startsWith('http://')`; set `server.errorPath = 'offline.html'`; never log values.
- [ ] Create `frontend/capacitor.config.js` using `resolveMobileConfig(process.env)` plus `plugins.SplashScreen` defaults (`launchShowDuration: 600`, `backgroundColor: '#111315'`, `showSpinner: false`). Keep `webDir: 'dist'`. **Module-system check:** `capacitor.config.js` imports an ES module from `src/`. If `frontend/package.json` does not have `"type": "module"` (or the Capacitor CLI cannot load it), keep the resolver as a plain CommonJS/ESM file the CLI can load (for example `frontend/scripts/mobileConfig.cjs`, re-exported for Jest) rather than forcing a module-type change. Confirm the CLI loads the config by running `npx cap sync android` in Task 5 and checking the generated `android/app/src/main/assets/capacitor.config.json`.
- [ ] Create `frontend/public/offline.html` as described above (Vite copies `public/` into `dist/`). After `npm --prefix frontend run build`, assert `test -s frontend/dist/offline.html`.
- [ ] Install packages from `frontend/` with exact versions (no carets):
  - `npm install --save-exact @capacitor/core@9.2.1 @capacitor/android@9.2.1 @capacitor/app@9.0.3 @capacitor/status-bar@9.0.3 @capacitor/splash-screen@9.0.3 @capacitor/browser@9.0.3`
  - `npm install --save-dev --save-exact @capacitor/cli@9.2.1 @capacitor/assets@4.0.0`
- [ ] Re-run targeted test; run `npm --prefix frontend run lint` and `npm --prefix frontend run build`; commit `Task 1: add Capacitor mobile config, offline fallback and dependencies`.

### Task 2: Build version manifest and live version watcher

**Files:**
- Modify: `frontend/vite.config.js`
- Create: `frontend/src/utils/liveVersion.js`
- Create: `frontend/src/__tests__/liveVersion.test.js`
- Modify: `frontend/nginx.conf` (no-cache headers, see below)
- Modify: the existing PWA/service-worker setup (see below)
- Modify: `.gitignore` if generated `dist/` already covered (no change expected; `dist/` is already ignored)

**Interfaces:**
- `parseVersionText(text) -> string` (first non-empty line trimmed)
- `isValidVersion(value) -> boolean` (`/^[A-Za-z0-9._:+ -]{1,128}$/`; rejects HTML such as `<!doctype html>` and anything empty or over-long)
- `shouldReloadForVersion(current, latest) -> boolean` (`Boolean(current && latest && current !== latest)`)
- `createVersionWatcher({ fetchImpl = fetch, reload = () => window.location.reload() } = {}) -> { prime(), check(), stop(), getCurrent() }`
  - `prime()` fetches `/version.txt` with `{ cache: 'no-store' }`, stores the baseline only if `res.ok` and the parsed value passes `isValidVersion`; ignores errors/404/HTML.
  - `check()` returns `false` when not primed, in-flight, response not ok, latest invalid/empty, same value, or fetch fails; otherwise updates baseline and calls `reload()` once, returning `true`.
- Vite config: proxy targets come from `process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000'` for both `/api` and `/api/socket.io` (**the Socket.IO entry needs `ws: true`**, otherwise websocket upgrades fail through the dev proxy); add an inline plugin with `apply: 'build'` and a `closeBundle` hook that writes `dist/version.txt` containing `${process.env.BUILD_REF || 'local'}-${Date.now().toString(36)}`.

- [ ] Write failing tests in `frontend/src/__tests__/liveVersion.test.js` covering: first-line/CRLF parsing (`'dev 2026-12-24T10:00:00Z\r\n' -> 'dev 2026-12-24T10:00:00Z'`), `isValidVersion` (accepts `local-m5x2k9`, rejects `<!doctype html>`, empty, 200+ chars), changed/same/empty comparisons, reload once and baseline update, duplicate concurrent checks blocked while in flight, fetch rejection leaves baseline and does not reload, **an HTML 200 response never primes or reloads**, `res.ok === false` never reloads, `stop()` prevents later reloads. Use fake `fetchImpl` returning `{ ok: true, text: async () => ... }` and a `reload = jest.fn()`.
- [ ] Run targeted test (expect failure).
- [ ] Implement `frontend/src/utils/liveVersion.js` exactly; no `setInterval` (resume/visibility events drive checks).
- [ ] Patch `frontend/vite.config.js` for `VITE_API_PROXY_TARGET` (with `ws: true` on the socket proxy) and version emission; keep sourcemap false/outDir `dist`.
- [ ] **Cache rules (required, otherwise auto-reload can show the old build):**
  - In `frontend/nginx.conf`, add `location = /version.txt { add_header Cache-Control "no-store"; try_files $uri =404; }` so a missing file returns 404 instead of the SPA fallback; keep `index.html` uncached.
  - Inspect the existing service-worker/PWA config. `/version.txt` and `index.html` must be excluded from precache and runtime caching (network-only), and the service worker must activate new versions (`skipWaiting` + `clientsClaim`, or the plugin's equivalent). Document what was found and changed.
- [ ] Run targeted test, `npm --prefix frontend run build`, and `test -s frontend/dist/version.txt`; commit `Task 2: emit build version and detect live updates`.

### Task 3: Native back/status rules, native shell and boot hook

**Files:**
- Create: `frontend/src/utils/nativePlatform.js`
- Create: `frontend/src/utils/nativeBack.js`
- Create: `frontend/src/utils/statusBar.js`
- Create: `frontend/src/utils/nativeShell.js`
- Create: `frontend/src/__tests__/nativeShellRules.test.js`
- Modify: `frontend/src/main.jsx`

**Interfaces:**
- `isNativeShell(win = window) -> boolean` (`Boolean(win?.Capacitor?.isNativePlatform?.())`)
- `OVERLAY_SELECTOR = '[role="dialog"], .mobile-bottom-nav__scrim, .sidebar--open, .profile-menu__panel'`
- `decideAndroidBack({ hasOverlay, canGoBack, historyLength }) -> 'close-overlay' | 'history-back' | 'exit-app'`
- `statusBarForTheme(theme) -> { style: 'DARK' | 'LIGHT', color: '#111315' | '#F5F3EE' }` (`theme === 'light'` => `{ style: 'LIGHT', color: '#F5F3EE' }`; anything else dark)
- `initNativeShell() -> Promise<() => void>` (resolves cleanup/no-op on web)

- [ ] Write failing tests for `decideAndroidBack` (overlay wins even when canGoBack; history-back when `canGoBack` or `historyLength > 1`; exit only otherwise), `statusBarForTheme` (dark, light, unknown), and `isNativeShell` (missing `window.Capacitor`, `isNativePlatform` false/true).
- [ ] Run targeted test (expect failure).
- [ ] Implement the three pure modules.
- [ ] **Escape-handler audit:** for every selector in `OVERLAY_SELECTOR`, confirm in the existing components that pressing Escape closes it. Where one does not (for example the mobile sidebar drawer or profile menu), add an Escape handler and a small test. Confirm `.sidebar--open` only matches the mobile drawer, not the persistent desktop sidebar. Confirm the `memospace:theme-changed` event used below already exists; if not, dispatch it where the theme is applied.
- [ ] Implement `frontend/src/utils/nativeShell.js`:
  - if `!isNativeShell()` return `() => {}`;
  - dynamic import `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/splash-screen`;
  - create version watcher via `createVersionWatcher`; `await watcher.prime()`;
  - register `App.addListener('backButton', ({ canGoBack }) => { ... })`; for `close-overlay` dispatch `new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })` on `document`; `history-back` -> `window.history.back()`; `exit-app` -> `App.exitApp()`;
  - register `App.addListener('appStateChange', ({ isActive }) => { if (isActive) watcher.check(); })` and `document.addEventListener('visibilitychange', () => { if (!document.hidden) watcher.check(); })`;
  - apply status bar using `statusBarForTheme(document.documentElement.dataset.theme)`: always call `StatusBar.setStyle` (`'DARK' -> Style.Dark`, `'LIGHT' -> Style.Light`); call `StatusBar.setBackgroundColor` **inside try/catch and only as a best effort**, because it has no effect on Android 15+ (edge-to-edge); the page background must paint behind the status bar (Task 4). Listen for `memospace:theme-changed` and re-apply;
  - register `appUrlOpen` (if present; completed in Task 6) and call `SplashScreen.hide()`;
  - return a cleanup that removes listeners, stops watcher.
- [ ] Patch `frontend/src/main.jsx`: after creating/rendering the root, `if (isNativeShell()) import('./utils/nativeShell.js').then(({ initNativeShell }) => initNativeShell());` (or call inside a helper) so the web path has zero native imports. Preserve existing service-worker registration behavior.
- [ ] Run targeted test; `npm --prefix frontend run lint`; `npm --prefix frontend run build`; verify web app still loads; commit `Task 3: wire native shell for back, status bar, splash and live version`.

### Task 4: Safe areas, status bar and mobile keyboard polish

**Files:**
- Modify: `frontend/src/styles.css` (mobile media-query block only; append a clearly commented `/* Hybrid mobile shell */` section)
- Modify: `frontend/index.html` only if viewport-fit=cover is missing (verify first; it should already be present)

- [ ] Inspect existing `.app-header`, `.shell`, `.note-editor-shell`, `.mobile-bottom-nav` rules and their `env(safe-area-inset-*)` usage. Add top inset only when present: e.g. `@supports (padding: env(safe-area-inset-top)) { .shell { padding-top: calc(24px + env(safe-area-inset-top)); } }` scoped to mobile breakpoints so desktop spacing does not change; keep bottom-nav safe-area formula intact.
- [ ] Make the page background (`html`/`body` and the header) extend under the status bar so the bar looks correct on Android 15+ edge-to-edge, in both dark and light themes. Verify on an Android 15+ emulator in Task 8 that `env(safe-area-inset-top)` is non-zero inside the WebView; if it is zero, record it and fall back to a native-only CSS variable set from `nativeShell.js`.
- [ ] Add `html, body { overscroll-behavior-y: none; }` only if it does not break existing scroll containers; verify pages still scroll (note/editor/tasks) at 390x844 and 1440x900.
- [ ] Run frontend tests/lint/build; run a Playwright mobile viewport smoke (390x844) against the deployed origin (read-only: load pages, create no data) checking no horizontal overflow (`document.documentElement.scrollWidth <= innerWidth + 1`), no console errors, bottom nav not clipped; screenshot via `vision_analyze`. Commit `Task 4: add hybrid shell safe-area styling`.

### Task 5: Android platform, mobile scripts, assets and manifest

**Prerequisites:** Android project generation does not need the SDK, but building/running does. Record whether JDK 21 + Android SDK are installed before starting; do not fake build results. Capacitor requires the `webDir` to exist, so run `npm --prefix frontend run build` **before** `cap add` and every `cap sync`.

**Files:**
- Create: `frontend/scripts/mobile.mjs`
- Generate (committed): `frontend/android/` via `npx cap add android` in `frontend/`
- Create: `frontend/assets/icon-only.png`, `frontend/assets/icon-foreground.png`, `frontend/assets/icon-background.png`, `frontend/assets/splash.png`, `frontend/assets/splash-dark.png` (the directory and names `@capacitor/assets` 4.0.0 expects; icons at least 1024x1024, splash at least 2732x2732)
- Modify: `frontend/android/app/src/main/AndroidManifest.xml` (keyboard resize; cleartext only for HTTP dev/demo; intent-filter in Task 6)
- Modify: `frontend/package.json` scripts; modify `.gitignore`
- Create: `docs/MOBILE.md` (initial command section; extended in Task 7)

**Interfaces:**
- `node frontend/scripts/mobile.mjs sync|run|live|--help`:
  - loads allowlisted keys from repo-root `.env` (`CAPACITOR_SERVER_URL`, `CAPACITOR_APP_URL`, `VITE_API_PROXY_TARGET`) without logging values; environment variables already set win;
  - `--help`: prints usage for the commands below and exits 0;
  - every command first ensures `frontend/dist/index.html` exists (runs `npm run build` if missing);
  - `sync`: require a valid live URL via `resolveMobileConfig` semantics (fail with a clear message if none), run `npx cap sync android`;
  - `run`: `sync` then `npx cap run android`;
  - `live`: spawn `vite --host 0.0.0.0 --port 5173` from `frontend/`; choose the dev URL as `CAPACITOR_SERVER_URL` if provided, otherwise `http://10.0.2.2:5173` for an emulator (use `--device` to pick the machine's LAN IPv4 for a physical phone); export it so `sync`/`run` use it; print the URL the device should reach; handle SIGINT/SIGTERM cleanup. Do not print `.env` contents. Note that `cap sync` bakes the URL into the app, so switching between dev and deployed URLs requires a re-sync.
- npm scripts in `frontend/package.json`: `"dev:mobile": "vite --host 0.0.0.0 --port 5173"`, `"mobile:sync": "node scripts/mobile.mjs sync"`, `"mobile:android": "node scripts/mobile.mjs run"`, `"mobile:live": "node scripts/mobile.mjs live"`.

- [ ] Run `npm --prefix frontend run build`, then `cd frontend && npx cap add android`; confirm `frontend/android/gradlew` and wrapper are generated. Capacitor generates its own `frontend/android/.gitignore`; review it and add root `.gitignore` entries only for anything missing (`frontend/android/.gradle/`, `frontend/android/build/`, `frontend/android/app/build/`, `frontend/android/local.properties`, `frontend/android/app/src/main/assets/public/`, `frontend/android/app/src/main/assets/capacitor.config.json`); keep Gradle wrapper files tracked.
- [ ] Generate icons and splash with `@capacitor/assets` from a **source of at least 1024x1024 (icons) and 2732x2732 (splash)**; the existing 512px `frontend/public/pwa-maskable-512.png` is too small to use directly. Re-export the logo at the required size (no new third-party art), use background `#111315`, then run `npx capacitor-assets generate --android`; verify Android mipmap and splash resources exist.
- [ ] In `AndroidManifest.xml`: set `android:windowSoftInputMode="adjustResize"` on the main activity; verify cleartext handling for `http://` dev URLs (`server.cleartext: true` in config); do not enable cleartext for HTTPS production URLs. Set app label `MemoSpace`.
- [ ] Implement `frontend/scripts/mobile.mjs` with the allowlist/env precedence and commands above; add package scripts.
- [ ] Verify locally without SDK: `node frontend/scripts/mobile.mjs --help`; run `CAPACITOR_APP_URL=https://notes.example.com npm --prefix frontend run mobile:sync` (expect cap copy/sync; Gradle/SDK not invoked) and confirm `frontend/android/app/src/main/assets/capacitor.config.json` contains the `server.url`, `cleartext: false` and `errorPath: "offline.html"`, and that `android/app/src/main/assets/public/offline.html` exists. Run `npm --prefix frontend run lint` and `npm --prefix frontend run build`. Commit `Task 5: add Android platform, mobile scripts and assets`.

### Task 6: Native OAuth via system browser and custom-scheme return

**Files:**
- Create: `frontend/src/utils/nativeOAuth.js`
- Modify: `frontend/src/lib/supabase.js`
- Modify: `frontend/src/components/SocialAuthButtons.jsx`
- Modify: `frontend/src/utils/nativeShell.js` (appUrlOpen)
- Modify: `frontend/android/app/src/main/AndroidManifest.xml` (intent-filter)
- Create: `frontend/src/__tests__/nativeOAuth.test.js`
- Modify existing OAuth tests/mocks only where signature changed (`redirectBrowser`)

**Interfaces:**
- `NATIVE_OAUTH_REDIRECT = 'memospace://auth/callback'`
- `oauthRedirectTo({ isNative, origin }) -> string` (`isNative ? `${origin}/auth/callback?native=1` : `${origin}/auth/callback``)
- `buildNativeRelayUrl(search) -> string` (browser callback relays code/error to `memospace://auth/callback?...`, stripping the `native` marker)
- `buildInAppCallbackPath(callbackUrl) -> string | null` (**single parameter; the origin is applied by the caller**):
  - only accepts `memospace://auth/callback...` (protocol `memospace:`, host `auth`, pathname `/callback`); returns `/auth/callback${search}` preserving `?code=...` or `?error=...&error_code=...`;
  - returns `null` for other schemes/hosts/malformed URLs; no token/credential logging.
- `redirectBrowser(url, { native = false } = {})`: native dynamically imports `@capacitor/browser` and calls `Browser.open({ url })`; web keeps `window.location.assign(url)`.

- [ ] Write failing tests for `oauthRedirectTo`, `buildInAppCallbackPath` (valid code, valid error params, wrong host/scheme/malformed null), and `nativeShell.js` deep-link handling using the pure helper.
- [ ] Implement `frontend/src/utils/nativeOAuth.js`.
- [ ] Patch `frontend/src/lib/supabase.js` `redirectBrowser` as above; patch `SocialAuthButtons.jsx` to use `oauthRedirectTo({ isNative: isNativeShell(), origin: window.location.origin })` for `redirectTo` and pass `{ native: isNativeShell() }` to `redirectBrowser`.
- [ ] Patch `nativeShell.js`: `App.addListener('appUrlOpen', ({ url }) => { const target = buildInAppCallbackPath(url); if (target) window.location.replace(`${window.location.origin}${target}`); });` and call `Browser.close()` best-effort inside try/catch before navigating (it may be a no-op on Android). Ensure the existing `/auth/callback` route exchanges the PKCE code using the WebView's stored verifier.
- [ ] Add manifest intent-filter inside the main activity (`android:exported="true"` must already be set on it):
```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="memospace" android:host="auth" android:pathPrefix="/callback" />
</intent-filter>
```
- [ ] Security note to record in `docs/MOBILE.md`: a custom scheme can be claimed by other apps. This is acceptable here because the PKCE verifier never leaves the WebView, so an intercepted `code` is useless alone; for a store release, move to verified Android App Links over HTTPS.
- [ ] Run targeted new + existing frontend tests, lint, build; commit `Task 6: support native OAuth browser flow and deep-link callback`.
- [ ] External manual config note (document, do not commit credentials): reuse the existing web `<origin>/auth/callback` Supabase allowlist entry; the callback page relays `?native=1` to `memospace://auth/callback` (no custom-scheme allowlist entry required). If Google cannot be live-verified in this environment because of provider/credential restrictions, state that clearly in the report.

### Task 7: Documentation, env example and web regression verification

**Files:**
- Modify: `docs/MOBILE.md`
- Modify: `.env.example` (comments only; public non-secret placeholder values)
- Modify: `README.md` only if it has a setup/commands section that should link to `docs/MOBILE.md`

- [ ] Document in `docs/MOBILE.md`: prerequisites (Node 22; JDK and Android SDK/platform-tools/build-tools versions as reported by `npx cap doctor` and `android/variables.gradle`; Android Studio emulator or physical device), commands for `dev:mobile` + `mobile:live` hot reload (including emulator host `10.0.2.2:5173` vs physical-device LAN IP and reachability/firewall), deployed live shell (`CAPACITOR_APP_URL`), version auto-reload behavior and its cache requirements, the offline fallback page, OAuth redirect allowlist and custom-scheme note, HTTP-vs-HTTPS and cookie `Secure` warning, troubleshooting (WebView network error, port 5173 reachability, `adb devices`), and the fact that native shell/plugin changes require rebuilding the APK while web UI changes do not.
- [ ] Add commented keys to `.env.example`: `# CAPACITOR_APP_URL=https://your-domain.example` (deployed live shell, required for `mobile:sync`), `# CAPACITOR_SERVER_URL=` (dev override), `# VITE_API_PROXY_TARGET=http://localhost:5000` (host dev), noting `.env` is local-only and never commit real credentials or the real server address.
- [ ] Run full web checks: `npm --prefix frontend test -- --runInBand --watchAll=false`, `npm --prefix frontend run lint`, `npm --prefix frontend run build`, `npm --prefix backend test` (or targeted if full backend exceeds foreground limit; full run in background), `npm --prefix backend run lint`. Confirm `frontend/dist/version.txt` and `frontend/dist/offline.html` exist.
- [ ] Run Playwright smoke at 390x844 and 1920x1080 against the deployed origin: page loads, no console errors, no horizontal overflow, bottom nav hidden on desktop and visible on mobile, safe-area/inset CSS not clipped; `GET /version.txt` returns a valid single-line value (not HTML); inspect screenshots with `vision_analyze`. Do not leave test data/audit users behind.
- [ ] Commit `Task 7: document hybrid mobile workflow and verify web regression`.

### Task 8: Android live-reload and APK smoke (requires native toolchain)

**Prerequisite gate:** run `java -version`, `adb version`, `./gradlew --version`, `npx cap doctor`, and confirm `ANDROID_HOME`/`ANDROID_SDK_ROOT` has the platform and build-tools matching `frontend/android/variables.gradle`. The current host has none of these (`which java adb gradle` returned nothing), so this task is blocked until the JDK and Android SDK command-line tools are installed (or run on a machine with Android Studio). Do not report it verified until `adb devices` shows a booted emulator/device and the APK installs. **Also deploy the branch's web build (Tasks 1 to 6) to the target origin first**, because the APK loads whatever that origin serves.

- [ ] Install/verify prerequisites on a build machine; run `adb devices` and start an emulator if needed (use an Android 15+ image for at least one pass to cover edge-to-edge).
- [ ] **Live reload check:** terminal A `npm --prefix frontend run dev:mobile` (Vite on `0.0.0.0:5173`); terminal B `CAPACITOR_SERVER_URL=http://10.0.2.2:5173 npm --prefix frontend run mobile:android` (emulator) or use the host LAN IP for a physical device. Confirm app opens Vite content and that Socket.IO connects (check the network log for a websocket upgrade). Edit a visible label in `frontend/src/pages/Login.jsx` and save; confirm the WebView updates within a few seconds without reinstalling.
- [ ] **Deployed reflection check:** run `CAPACITOR_APP_URL=<deployed origin> npm --prefix frontend run mobile:android`; confirm login page loads from the hosted origin with email/password login working (this verifies that httpOnly cookies are accepted over the chosen transport). Rebuild/redeploy only the web frontend after changing a visible label; verify `/version.txt` changed; background and resume the app and confirm the WebView reloads once and shows the new label (and does not reload again on further resumes). Verify backend API calls and httpOnly cookie login still work.
- [ ] **Offline check:** enable airplane mode, force-stop and relaunch the app; confirm `offline.html` shows (no blank WebView). Disable airplane mode, relaunch, confirm normal load.
- [ ] **Native UX checks:** status bar icon style follows dark/light theme and the page paints correctly behind it (also on Android 15+); open a modal/bottom-nav sheet and press Android back closes it first, then history back, then exits from root; keyboard focuses editor and resizes without clipping; safe areas on notch/gesture emulator; splash/icon show MemoSpace branding.
- [ ] **OAuth check:** tap Continue with Google; confirm system browser opens Google (not embedded WebView), the browser callback shows "Returning to MemoSpace" and returns via `memospace://auth/callback` into `/auth/callback` and signs in; also test cancelling in the browser and confirm the existing AuthCallback error message appears; if Supabase allowlist/provider blocks it, record the exact error and leave as an external config blocker, never fabricate success.
- [ ] Build debug APK with `cd frontend/android && ./gradlew assembleDebug` (or `npm --prefix frontend run mobile:sync` then `./gradlew`); confirm `frontend/android/app/build/outputs/apk/debug/app-debug.apk` exists; install with `adb install -r` and launch once.
- [ ] Record verified commands/output in the PR/report; if blocked, state the missing prerequisite and leave Task 8 unchecked. Do not merge; report PR link and evidence.

---

## Out of scope / future follow-ups

- Bundled offline-first APK flavor (Approach B) with HTTPS + cross-origin auth/CORS.
- iOS/Xcode project generation/build on macOS.
- Play Store signing, internal testing track, store listing and verified Android App Links.
- Native push notifications.

---

## Corrections applied (changes from the original plan)

1. **Offline/error path was promised but never built.** Review Focus required "no blank WebView", yet no task implemented it. Added `server.errorPath: 'offline.html'`, the `public/offline.html` page, updated tests, and an airplane-mode check in Task 8.
2. **Version watcher could be fooled by HTML.** A server or Vite dev SPA fallback can answer `/version.txt` with `index.html` and status 200. Added `isValidVersion`, `res.ok` checks, tests, and an nginx rule returning 404 for a missing file.
3. **Stale-build risk from caching.** Added required no-cache rules for `/version.txt` and `index.html` (nginx and the existing service worker, with `skipWaiting`/`clientsClaim`), otherwise a reload could show the old build.
4. **Version plugin hardening.** The `closeBundle` plugin now uses `apply: 'build'`.
5. **Socket.IO dev proxy** needed `ws: true`; added.
6. **Status bar on Android 15+.** `StatusBar.setBackgroundColor` and `overlaysWebView` no longer work on Android 15+ (edge-to-edge). The plan now treats it as best effort and requires the page to paint behind the status bar, with an Android 15+ emulator check.
7. **Wrong asset tool conventions.** `@capacitor/assets` 4.0.0 reads from `assets/` (`icon-only.png`, `icon-foreground.png`, `icon-background.png`, `splash.png`, `splash-dark.png`) and needs icons of at least 1024x1024 and splash of at least 2732x2732. The plan used `resources/icon.png` and a 512px source.
8. **"Exact packages" but caret ranges.** Install commands now use `--save-exact` with pinned versions.
9. **Contradiction about a default URL.** Architecture claimed a default demo URL while Task 1's tests (and `mobile.mjs`) required none. Now: no default; a URL is required to sync.
10. **Hardcoded server IP in repo and tests.** Replaced with placeholders; the real address stays in the local `.env`.
11. **Missing build step.** Capacitor needs `webDir` (`dist`) to exist for `cap add` and `cap sync`; added a build step and a guard in `mobile.mjs`. Added the missing `--help` behavior and clarified emulator (`10.0.2.2`) vs physical-device URL selection in `live`.
12. **Transport and cookie security.** The plan assumed cookies and login "keep working unchanged" over a public HTTP address. Added a transport-security constraint (HTTPS for real use), a warning that `Secure` cookies are not stored over `http://`, and a login/cookie check in Task 8.
13. **Deployment order gap.** The APK loads the hosted origin, so the native-shell code must be deployed there first. Added to the Architecture note and the Task 8 gate.
14. **Back-button assumptions unverified.** The synthetic Escape event only works if each overlay handles Escape; added an audit step and tests, plus a check that `.sidebar--open` matches only the mobile drawer and that `memospace:theme-changed` exists.
15. **OAuth interface cleanup.** `buildInAppCallbackPath` took an unused `origin` parameter; removed it. `Browser.close()` is now explicitly best-effort. Added a custom-scheme note (PKCE makes interception harmless; use App Links for a store release) and a cancel-flow test.
16. **Config loading risk.** `capacitor.config.js` imports an ES module from `src/`; added a module-system check and a verifiable result (generated `capacitor.config.json`).
17. **Hard-coded toolchain numbers.** "Platform 36" and "JDK 21" were asserted without a source; the plan now derives them from `npx cap doctor` and `android/variables.gradle`.
18. **Redundant `.gitignore` edits.** Capacitor generates its own `android/.gitignore`; the plan now reviews it and adds only missing entries, including the generated `capacitor.config.json` that contains the server URL.
