# Hybrid Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not implement until the spec/plan is approved; when approved, work only on a `feat/*` branch and open one PR to `develop`.

**Goal:** Wrap MemoSpace's existing React web app in a Capacitor 9 Android shell so changes to the web app reflect in the mobile app while developing (Vite hot reload) and after deploying (version-check auto-reload), with native back/status-bar/splash/OAuth polish and no backend schema/API changes.

**Architecture:** Capacitor live/remote shell: `server.url` points at the deployed MemoSpace origin (`CAPACITOR_APP_URL`, default demo `http://169.58.108.61:8200`) or at Vite (`CAPACITOR_SERVER_URL`, `:5173`) during development. The WebView loads the same-origin hosted app, so `/api`, cookies, Socket.IO, 2FA, offline store and appearance keep working unchanged. A `/version.txt` watcher reloads once when the deployed build changes. Native-only code is lazily loaded and no-ops on web.

**Tech Stack:** React 19 + Vite 8 (existing `frontend/`), Capacitor 9.2.1 (`core`, `cli`, `android`), Capacitor plugins 9.0.3 (`app`, `status-bar`, `splash-screen`, `browser`), `@capacitor/assets` 4.0.0, Jest 30 + React Testing Library, Playwright (available globally), Android Gradle project.

**Spec:** `docs/superpowers/specs/2026-12-24-hybrid-mobile-app-design.md`

## Global Constraints

- Never commit or push on `develop` or `main`; branch `feat/hybrid-mobile-app` is already cut from `origin/develop`. Do not merge the PR; report its link.
- No backend migrations/API changes. Never trust client-supplied user IDs; never hardcode credentials or secrets. Only public, non-secret URLs go into config; local values stay in gitignored `.env`.
- Keep MemoSpace's existing dark palette and responsive rules; mobile bottom nav stays mobile-only; desktop sidebar unchanged.
- Existing verification commands must stay green: `npm --prefix backend test`, `npm --prefix backend run lint`, `npm --prefix frontend test`, `npm --prefix frontend run lint`, `npm --prefix frontend run build`.
- Playwright/global binary needs `LD_LIBRARY_PATH=<scratch>/pwlibs/root/usr/lib/x86_64-linux-gnu`.
- Do not claim Android build/emulator verification on this host until JDK 21 + Android SDK are installed; web/build verification can run now.

## Review Focus (failure modes to cover)

- **Remote app unreachable at launch:** configure a clear native error path / document expected connection failure; the app must not show a blank WebView.
- **Version check failure or loop:** `/version.txt` 404, network error, empty text or repeated resume events must never reload in a loop; reload only when a non-empty value differs from the boot value and only once per change.
- **Concurrent foreground events:** app resume + visibilitychange firing together must de-duplicate in-flight checks.
- **Android back button:** open modal, bottom-nav sheet or sidebar closes first; otherwise history back; only `exitApp` at root with no history. Malformed deep-link URLs are ignored.
- **Native vs web OAuth:** non-native flow stays `window.location.assign`; native uses system browser + `memospace://auth/callback` and returns to `/auth/callback` with the existing PKCE verifier; cancelled/error callbacks surface the existing AuthCallback message.
- **Cleartext/HTTP:** cleartext is only for the HTTP demo/dev URL; production/store URL must be HTTPS. URL validation rejects non-http(s) schemes.
- **Safe areas/keyboard:** notch/gesture-bar insets and keyboard resize do not clip the bottom nav or editor; desktop layout is unchanged.

---

### Task 1: Mobile config resolver and Capacitor dependencies

**Files:**
- Create: `frontend/src/utils/mobileConfig.js`
- Create: `frontend/src/__tests__/mobileConfig.test.js`
- Create: `frontend/capacitor.config.js`
- Modify: `frontend/package.json` (scripts/dependencies; install exact packages with npm)

**Interfaces:**
- `MOBILE_APP_ID = 'com.memospace.app'`, `MOBILE_APP_NAME = 'MemoSpace'`
- `resolveMobileConfig(env = process.env) -> { appId, appName, webDir: 'dist', server?: { url, cleartext } }`

- [ ] Write failing tests in `frontend/src/__tests__/mobileConfig.test.js`:

```js
import { MOBILE_APP_ID, MOBILE_APP_NAME, resolveMobileConfig } from '../utils/mobileConfig.js';

test('defaults to bundled config when no URL is set', () => {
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
    CAPACITOR_APP_URL: 'http://169.58.108.61:8200',
  });
  expect(config.server).toEqual({ url: 'http://10.0.2.2:5173', cleartext: true });
});

test('marks https live URLs as non-cleartext', () => {
  const config = resolveMobileConfig({ CAPACITOR_APP_URL: 'https://notes.example.com/' });
  expect(config.server).toEqual({ url: 'https://notes.example.com', cleartext: false });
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
  - read `CAPACITOR_SERVER_URL || CAPACITOR_APP_URL`; trim; if empty return base object only;
  - validate `/^https?:\/\//i` and `new URL` parse; throw `new Error('Invalid Capacitor URL: expected http:// or https://')` otherwise;
  - strip a trailing `/`; set `server.cleartext = url.startsWith('http://')`; never log values.
- [ ] Create `frontend/capacitor.config.js` using `resolveMobileConfig(process.env)` plus `plugins.SplashScreen` defaults (`launchShowDuration: 600`, `backgroundColor: '#111315'`, `showSpinner: false`). Keep `webDir: 'dist'`.
- [ ] Install packages from `frontend/`:
  - `npm install @capacitor/core@^9.2.1 @capacitor/android@^9.2.1 @capacitor/app@^9.0.3 @capacitor/status-bar@^9.0.3 @capacitor/splash-screen@^9.0.3 @capacitor/browser@^9.0.3`
  - `npm install --save-dev @capacitor/cli@^9.2.1 @capacitor/assets@^4.0.0`
- [ ] Re-run targeted test; run `npm --prefix frontend run lint` and `npm --prefix frontend run build`; commit `Task 1: add Capacitor mobile config and dependencies`.

### Task 2: Build version manifest and live version watcher

**Files:**
- Modify: `frontend/vite.config.js`
- Create: `frontend/src/utils/liveVersion.js`
- Create: `frontend/src/__tests__/liveVersion.test.js`
- Modify: `.gitignore` if generated `dist/` already covered (no change expected; `dist/` is already ignored)

**Interfaces:**
- `parseVersionText(text) -> string` (first non-empty line trimmed)
- `shouldReloadForVersion(current, latest) -> boolean` (`Boolean(current && latest && current !== latest)`)
- `createVersionWatcher({ fetchImpl = fetch, reload = () => window.location.reload() } = {}) -> { prime(), check(), stop(), getCurrent() }`
  - `prime()` fetches `/version.txt` with `{ cache: 'no-store' }`, stores non-empty baseline; ignores errors/404.
  - `check()` returns `false` when not primed, in-flight, empty latest, same value, or fetch fails; otherwise updates baseline and calls `reload()` once, returning `true`.
- Vite config: proxy targets come from `process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000'` for both `/api` and `/api/socket.io`; add an inline `closeBundle` plugin that writes `dist/version.txt` containing `${process.env.BUILD_REF || 'local'}-${Date.now().toString(36)}`.

- [ ] Write failing tests in `frontend/src/__tests__/liveVersion.test.js` covering: first-line/CRLF parsing (`'dev 2026-12-24T10:00:00Z\r\n' -> 'dev 2026-12-24T10:00:00Z'`), changed/same/empty comparisons, reload once and baseline update, duplicate concurrent checks blocked while in flight, fetch rejection leaves baseline and does not reload, `stop()` prevents later reloads. Use fake `fetchImpl` returning `{ ok: true, text: async () => ... }` and a `reload = jest.fn()`.
- [ ] Run targeted test (expect failure).
- [ ] Implement `frontend/src/utils/liveVersion.js` exactly; no `setInterval` (resume/visibility events drive checks).
- [ ] Patch `frontend/vite.config.js` for `VITE_API_PROXY_TARGET` and version emission; keep sourcemap false/outDir `dist`.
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
- [ ] Implement `frontend/src/utils/nativeShell.js`:
  - if `!isNativeShell()` return `() => {}`;
  - dynamic import `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/splash-screen`;
  - create version watcher via `createVersionWatcher`; `await watcher.prime()`;
  - register `App.addListener('backButton', ({ canGoBack }) => { ... })`; for `close-overlay` dispatch `new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })` on `document`; `history-back` -> `window.history.back()`; `exit-app` -> `App.exitApp()`;
  - register `App.addListener('appStateChange', ({ isActive }) => { if (isActive) watcher.check(); })` and `document.addEventListener('visibilitychange', () => { if (!document.hidden) watcher.check(); })`;
  - apply status bar using `statusBarForTheme(document.documentElement.dataset.theme)` (`StatusBar.setBackgroundColor`, `StatusBar.setStyle` mapping `'DARK' -> Style.Dark`, `'LIGHT' -> Style.Light`); listen for `memospace:theme-changed` and re-apply;
  - register `appUrlOpen` (if present; completed in Task 6) and call `SplashScreen.hide()`;
  - return a cleanup that removes listeners, stops watcher.
- [ ] Patch `frontend/src/main.jsx`: after creating/rendering the root, `if (isNativeShell()) import('./utils/nativeShell.js').then(({ initNativeShell }) => initNativeShell());` (or call inside a helper) so the web path has zero native imports. Preserve existing service-worker registration behavior.
- [ ] Run targeted test; `npm --prefix frontend run lint`; `npm --prefix frontend run build`; verify web app still loads; commit `Task 3: wire native shell for back, status bar, splash and live version`.

### Task 4: Safe areas and mobile keyboard polish

**Files:**
- Modify: `frontend/src/styles.css` (mobile media-query block only; append a clearly commented `/* Hybrid mobile shell */` section)
- Modify: `frontend/index.html` only if viewport-fit=cover is missing (verify first; it should already be present)

- [ ] Inspect existing `.app-header`, `.shell`, `.note-editor-shell`, `.mobile-bottom-nav` rules and their `env(safe-area-inset-*)` usage. Add top inset only when present: e.g. `@supports (padding: env(safe-area-inset-top)) { .shell { padding-top: calc(24px + env(safe-area-inset-top)); } }` scoped to mobile breakpoints so desktop spacing does not change; keep bottom-nav safe-area formula intact.
- [ ] Add `html, body { overscroll-behavior-y: none; }` only if it does not break existing scroll containers; verify pages still scroll (note/editor/tasks) at 390x844 and 1440x900.
- [ ] Run frontend tests/lint/build; run a Playwright mobile viewport smoke (390x844) on `http://169.58.108.61:8200` checking no horizontal overflow (`document.documentElement.scrollWidth <= innerWidth + 1`), no console errors, bottom nav not clipped; screenshot via `vision_analyze`. Commit `Task 4: add hybrid shell safe-area styling`.

### Task 5: Android platform, mobile scripts, assets and manifest

**Prerequisites:** Android project generation does not need the SDK, but building/running does. Record whether JDK 21 + Android SDK are installed before starting; do not fake build results.

**Files:**
- Create: `frontend/scripts/mobile.mjs`
- Generate (committed): `frontend/android/` via `npx cap add android` in `frontend/`
- Create: `frontend/resources/icon.png` and `frontend/resources/splash.png` from existing `frontend/public/pwa-maskable-512.png` / dark `#111315` splash source (use `@capacitor/assets` 4.0.0)
- Modify: `frontend/android/app/src/main/AndroidManifest.xml` (keyboard resize; cleartext only for HTTP demo; intent-filter in Task 6)
- Modify: `frontend/package.json` scripts; modify `.gitignore`
- Create: `docs/MOBILE.md` (initial command section; extended in Task 7)

**Interfaces:**
- `node frontend/scripts/mobile.mjs sync|run|live`:
  - loads allowlisted keys from repo-root `.env` (`CAPACITOR_SERVER_URL`, `CAPACITOR_APP_URL`, `VITE_API_PROXY_TARGET`) without logging values; environment variables already set win;
  - `sync`: require a valid live URL via `resolveMobileConfig` semantics, run `npx cap sync android`;
  - `run`: `sync` then `npx cap run android`;
  - `live`: spawn `vite --host 0.0.0.0 --port 5173` from `frontend/`, signal the selected dev URL (`http://<host>:5173`; `CAPACITOR_SERVER_URL` if provided) so `sync`/run uses it; print the URL the device should reach; handle SIGINT/SIGTERM cleanup. Do not print `.env` contents.
- npm scripts in `frontend/package.json`: `"dev:mobile": "vite --host 0.0.0.0 --port 5173"`, `"mobile:sync": "node scripts/mobile.mjs sync"`, `"mobile:android": "node scripts/mobile.mjs run"`, `"mobile:live": "node scripts/mobile.mjs live"`.

- [ ] Run `cd frontend && npx cap add android`; confirm `frontend/android/gradlew` and wrapper are generated. Add `.gitignore` entries for `frontend/android/.gradle/`, `frontend/android/build/`, `frontend/android/app/build/`, `frontend/android/local.properties`, `frontend/android/app/src/main/assets/public/`; keep Gradle wrapper files tracked.
- [ ] Copy/generate icons and splash from existing PWA maskable 512 asset using `@capacitor/assets`, with background `#111315`; verify Android mipmap resources exist (no new third-party art).
- [ ] In `AndroidManifest.xml`: set `android:windowSoftInputMode="adjustResize"` on the main activity; verify cleartext handling for `http://` dev/demo URL (`CAPACITOR_SERVER_URL`/`CAPACITOR_APP_URL` config `cleartext: true`); do not enable cleartext for HTTPS production URLs. Set app label `MemoSpace`.
- [ ] Implement `frontend/scripts/mobile.mjs` with the allowlist/env precedence and commands above; add package scripts.
- [ ] Verify locally without SDK: `node frontend/scripts/mobile.mjs --help`, run `CAPACITOR_APP_URL=http://169.58.108.61:8200 npm --prefix frontend run mobile:sync` (expect cap copy/sync; note Gradle/SDK not invoked), and confirm `frontend/capacitor.config.js` resolves the URL. Run `npm --prefix frontend run lint` and `npm --prefix frontend run build`. Commit `Task 5: add Android platform, mobile scripts and assets`.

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
- `oauthRedirectTo({ isNative, origin }) -> string` (`isNative ? NATIVE_OAUTH_REDIRECT : `${origin}/auth/callback``)
- `buildInAppCallbackPath(callbackUrl, origin) -> string | null`:
  - only accepts `memospace://auth/callback...` (protocol `memospace:`, host `auth`, pathname `/callback`); returns `/auth/callback${search}` preserving `?code=...` or `?error=...&error_code=...`;
  - returns `null` for other schemes/hosts/malformed URLs; no token/credential logging.
- `redirectBrowser(url, { native = false } = {})`: native dynamically imports `@capacitor/browser` and calls `Browser.open({ url })`; web keeps `window.location.assign(url)`.

- [ ] Write failing tests for `oauthRedirectTo`, `buildInAppCallbackPath` (valid code, valid error params, wrong host/scheme/malformed null), and `nativeShell.js` deep-link handling using the pure helper.
- [ ] Implement `frontend/src/utils/nativeOAuth.js`.
- [ ] Patch `frontend/src/lib/supabase.js` `redirectBrowser` as above; patch `SocialAuthButtons.jsx` to use `oauthRedirectTo({ isNative: isNativeShell(), origin: window.location.origin })` for `redirectTo` and pass `{ native: isNativeShell() }` to `redirectBrowser`.
- [ ] Patch `nativeShell.js`: `App.addListener('appUrlOpen', ({ url }) => { const target = buildInAppCallbackPath(url, window.location.origin); if (target) window.location.replace(`${window.location.origin}${target}`); });` and close browser best-effort before navigating. Ensure existing `/auth/callback` route exchanges the PKCE code using the WebView's stored verifier.
- [ ] Add manifest intent-filter inside the main activity:
```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="memospace" android:host="auth" android:pathPrefix="/callback" />
</intent-filter>
```
- [ ] Run targeted new + existing frontend tests, lint, build; commit `Task 6: support native OAuth browser flow and deep-link callback`.
- [ ] External manual config note (document, do not commit credentials): add `memospace://auth/callback` to Supabase Auth redirect allowlist; if Google cannot be live-verified in this environment because of provider/credential restrictions, state that clearly in the report.

### Task 7: Documentation, env example and web regression verification

**Files:**
- Modify: `docs/MOBILE.md`
- Modify: `.env.example` (comments only; public non-secret example values)
- Modify: `README.md` only if it has a setup/commands section that should link to `docs/MOBILE.md`

- [ ] Document in `docs/MOBILE.md`: prerequisites (Node 22; JDK 21 + Android SDK/platform-tools/build-tools for native build; Android Studio emulator or physical device), commands for `dev:mobile` + `mobile:live` hot reload (including emulator host `10.0.2.2:5173` vs physical-device LAN IP and reachability/firewall), deployed live shell (`CAPACITOR_APP_URL`), version auto-reload behavior, OAuth redirect allowlist, HTTP demo vs HTTPS release warning, troubleshooting (WebView network error, port 5173 reachability, `adb devices`), and the fact that native shell/plugin changes require rebuilding the APK while web UI changes do not.
- [ ] Add commented keys to `.env.example`: `CAPACITOR_APP_URL=http://169.58.108.61:8200` (deployed live shell), `CAPACITOR_SERVER_URL=` (dev override), `VITE_API_PROXY_TARGET=http://localhost:5000` (host dev), noting `.env` is local-only and never commit real credentials.
- [ ] Run full web checks: `npm --prefix frontend test -- --runInBand --watchAll=false`, `npm --prefix frontend run lint`, `npm --prefix frontend run build`, `npm --prefix backend test` (or targeted if full backend exceeds foreground limit; full run in background), `npm --prefix backend run lint`. Confirm `frontend/dist/version.txt` exists.
- [ ] Run Playwright smoke at 390x844 and 1920x1080 against `http://169.58.108.61:8200`: page loads, no console errors, no horizontal overflow, bottom nav hidden on desktop and visible on mobile, safe-area/inset CSS not clipped; inspect screenshots with `vision_analyze`. Do not leave test data/audit users behind.
- [ ] Commit `Task 7: document hybrid mobile workflow and verify web regression`.

### Task 8: Android live-reload and APK smoke (requires native toolchain)

**Prerequisite gate:** run `java -version` (expect JDK 21), `adb version`, `gradle -v` or `./gradlew --version`, and confirm `ANDROID_HOME`/`ANDROID_SDK_ROOT` with platform 36 + build-tools. The current host has none of these (`which java adb gradle` returned nothing), so this task is blocked until OpenJDK 21 + Android SDK command-line tools are installed (or run on a machine with Android Studio). Do not report it verified until `adb devices` shows a booted emulator/device and the APK installs.

- [ ] Install/verify prerequisites on a build machine; run `adb devices` and start an emulator if needed.
- [ ] **Live reload check:** terminal A `npm --prefix frontend run dev:mobile` (Vite on `0.0.0.0:5173`); terminal B `CAPACITOR_SERVER_URL=http://10.0.2.2:5173 npm --prefix frontend run mobile:android` (emulator) or use the host LAN IP for a physical device. Confirm app opens Vite content. Edit a visible label in `frontend/src/pages/Login.jsx` and save; confirm the WebView updates within a few seconds without reinstalling.
- [ ] **Deployed reflection check:** run `CAPACITOR_APP_URL=http://169.58.108.61:8200 npm --prefix frontend run mobile:android`; confirm login page loads from the hosted origin with email/password login working. Rebuild/redeploy only the web frontend on the local demo stack after changing a visible label; verify `/version.txt` changed; background and resume the app and confirm the WebView reloads once and shows the new label. Verify backend API calls and httpOnly cookie login still work.
- [ ] **Native UX checks:** status bar follows dark/light theme; open a modal/bottom-nav sheet and press Android back closes it first, then history back, then exits from root; keyboard focuses editor and resizes without clipping; safe areas on notch/gesture emulator; splash/icon show MemoSpace branding.
- [ ] **OAuth check:** tap Continue with Google; confirm system browser opens Google (not embedded WebView), returning via `memospace://auth/callback` lands on `/auth/callback` and signs in; if Supabase allowlist/provider blocks it, record the exact error and leave as an external config blocker — never fabricate success.
- [ ] Build debug APK with `cd frontend/android && ./gradlew assembleDebug` (or `npm --prefix frontend run mobile:sync` then `./gradlew`); confirm `frontend/android/app/build/outputs/apk/debug/app-debug.apk` exists; install with `adb install -r` and launch once.
- [ ] Record verified commands/output in the PR/report; if blocked, state the missing prerequisite and leave Task 8 unchecked. Do not merge; report PR link and evidence.

---

## Out of scope / future follow-ups

- Bundled offline-first APK flavor (Approach B) with HTTPS + cross-origin auth/CORS.
- iOS/Xcode project generation/build on macOS.
- Play Store signing, internal testing track and store listing.
- Native push notifications.
