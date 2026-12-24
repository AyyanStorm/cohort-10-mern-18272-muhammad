# MemoSpace Hybrid Mobile App — Design

Date: 2026-12-24
Status: Draft for review (not approved yet; no implementation has started)

## Intent and why

MemoSpace already has a responsive React 19 web app with PWA/offline support, notes, tasks, databases, realtime sync, 2FA and appearance customization. The goal is an installable hybrid mobile app that reuses that app instead of rebuilding the UI, and that **reflects changes made to the web app**:

- While developing: edit frontend code, save, and see the change immediately in the running mobile app (hot reload over the dev server).
- After deploying: rebuild/redeploy the web app and have the installed app pick up the new build automatically without reinstalling or rebuilding the native shell.

## Goals

1. Android hybrid app (Capacitor 9) wrapping the existing `frontend/` React build.
2. Development live reload against Vite (`:5173`) on an emulator or physical device on the same network.
3. Deployed live shell: the WebView loads the hosted MemoSpace origin, so every deployed web change reflects in the app. A `/version.txt` check on app resume/foreground reloads the WebView once when the deployed build changes.
4. Native UX: Android back button closes open dialogs/overlays first, then navigates back, then exits; status bar colour/style follows the light/dark theme; splash screen uses the MemoSpace dark identity; safe-area padding for notches/gesture bars; keyboard resizes the WebView.
5. Existing authentication works natively: email/password, TOTP 2FA and Google OAuth. OAuth opens in the system browser (Chrome Custom Tabs via `@capacitor/browser`) and returns through a custom-scheme deep link into the existing `/auth/callback` route.
6. No backend schema or API changes; same-origin API and httpOnly cookie behaviour stays intact because the WebView loads the hosted origin.

## Non-goals

- Bundled offline APK that serves `dist` locally. That needs cross-origin auth/cookie work (`SameSite=None; Secure`, HTTPS, CORS) and would require a native rebuild for every UI change; it stays a separate future option.
- iOS build/signing (no macOS/Xcode here). The Capacitor config stays iOS-ready; adding `ios/` and building is a later task.
- Play Store/internal-track signing, store listing and release automation.
- Native push notifications, native share target and app-store packaging of the PWA share target.
- Native WebView offline shell: if the hosted URL is unreachable, the app shows a clear connection error rather than stale content.

## Constraints and environment facts

- Host: Linux, Node `v22.23.2`, npm `10.9.8`; Capacitor packages currently `9.2.1` (core/cli/android/ios) and plugins `9.0.3` (app/status-bar/splash-screen/browser).
- **Host currently has no `java`, `adb` or `gradle`.** Android build/emulator verification requires installing JDK 21 + Android SDK command-line tools/platform/build-tools; web-side tasks and unit tests can be verified here in the meantime.
- Existing web app is served at `http://169.58.108.61:8200` (API behind `/api` on the same nginx origin). The demo stack uses plain HTTP; production/store builds must use HTTPS.
- `frontend/Dockerfile` already writes `/version.txt` (`BUILD_REF timestamp`) and nginx serves it with `Cache-Control: no-store`; `index.html` is no-store and hashed assets are immutable.
- Repo rules apply: work on a `feat/*` branch cut from `origin/develop`, PRs target `develop`, never commit/push on `develop`/`main`, never merge automatically, no secrets in source; `.env` is local and `.env.example` is the only committed env file.
- Existing responsive design is already audited at 390/768/1024/1440/1920 px; mobile bottom nav is mobile-only; the desktop sidebar stays unchanged.

## Approaches considered

### A — Capacitor hybrid shell in live/remote mode (chosen)

The Capacitor Android shell loads the deployed MemoSpace web origin (`server.url` from env). Relative `/api` calls hit nginx on the same origin, so cookies, Socket.IO, offline store, 2FA and appearance all work unchanged. Dev mode points `server.url` at Vite `:5173` for hot reload. A version watcher reloads on app resume when `/version.txt` changes. Native-only work is limited to shell polish and OAuth deep-link handling.

Trade-off: the WebView needs network access to load the hosted app (and the PWA service worker still needs HTTPS/localhost, so HTTP demo has no app-shell cache). Web deployments reflect immediately; native-plugin/config changes still need an APK rebuild.

### B — Capacitor with bundled `dist` (not chosen)

Fully self-contained APK and works offline, but bundled `http://localhost` cannot call relative `/api`; it needs an absolute API URL, CORS allowlist and `SameSite=None; Secure` cookies over HTTPS (not possible on the plain-HTTP demo), plus a native rebuild for every UI change — directly against the "changes must reflect" requirement. Deferred as a future store/offline flavor.

### C — React Native / Expo rewrite (not chosen)

Would duplicate the whole feature set (notes, editor, databases, tasks, realtime, sharing, admin, 2FA, appearance, offline store) and would not reflect web changes at all. Rejected.

## Design details

### Config and scripts

- `frontend/src/utils/mobileConfig.js` exports `resolveMobileConfig(env = process.env)`:
  - always returns `appId: 'com.memospace.app'`, `appName: 'MemoSpace'`, `webDir: 'dist'`;
  - if `CAPACITOR_SERVER_URL` (dev live reload) or `CAPACITOR_APP_URL` (deployed live shell) is set, validates it is `http://` or `https://`, strips a trailing slash and adds `server: { url, cleartext: url.startsWith('http://') }`;
  - throws `Invalid Capacitor URL: …` for any other scheme so a bad env cannot silently break the build; no URL => bundled config (used only for experiments; documented as needing the future offline flavor).
- `frontend/capacitor.config.js` default-exports `resolveMobileConfig(process.env)` and SplashScreen plugin defaults (`launchShowDuration: 600`, `backgroundColor: '#111315'`, `showSpinner: false`).
- `frontend/scripts/mobile.mjs` loads the repo-root `.env` (only keys in an allowlist: `CAPACITOR_SERVER_URL`, `CAPACITOR_APP_URL`; never prints values), then runs `cap sync android` / `cap run android` / starts Vite on `0.0.0.0:5173` for live mode. npm scripts: `dev:mobile`, `mobile:sync`, `mobile:android`, `mobile:live`.
- No backend or database changes.

### Live change reflection

1. **Development**: `npm --prefix frontend run dev:mobile` starts Vite with HMR on `0.0.0.0:5173`; `CAPACITOR_SERVER_URL=http://<LAN-IP-or-10.0.2.2>:5173 npm --prefix frontend run mobile:android` points the WebView at Vite. Editing a file triggers HMR in the app. Vite proxy already forwards `/api`; its target becomes configurable via `VITE_API_PROXY_TARGET` (default `http://localhost:5000`, demo value `http://169.58.108.61:8100`).
2. **Deployed**: the app points at `CAPACITOR_APP_URL` (e.g. `http://169.58.108.61:8200`). `frontend/src/utils/liveVersion.js` captures `/version.txt` at shell boot and checks it on Capacitor `appStateChange` (active) and browser `visibilitychange` (visible). If the text differs from the boot value, it reloads the WebView once and updates its baseline; network errors/404s are ignored; checks are de-duplicated while in flight. The Vite build also emits `dist/version.txt` (`BUILD_REF` or `local`, plus a timestamp) so local/preview builds behave like the nginx container.

### Native shell

- `frontend/src/utils/nativePlatform.js`: `isNativeShell(win = window)` checks `win.Capacitor?.isNativePlatform?.() === true` (keeps web tests free of native imports).
- `frontend/src/utils/nativeShell.js`: `initNativeShell()` dynamically imports `@capacitor/app`, `@capacitor/status-bar` and `@capacitor/splash-screen`; no-ops on web.
  - Back button: if an open overlay exists (`[role="dialog"]`, `.mobile-bottom-nav__scrim`, `.sidebar--open`, `.profile-menu__panel`), dispatch `Escape`; otherwise if `canGoBack || history.length > 1`, `window.history.back()`; otherwise `App.exitApp()`.
  - Status bar: maps `data-theme` dark/light to Capacitor `Style.DARK`/`Style.LIGHT` and background `#111315`/`#F5F3EE`, re-applied on the existing `memospace:theme-changed` event.
  - Splash: hides after listeners are attached.
  - Version watcher: runs on resume and foreground; registered here.
  - Deep link: `App.addListener('appUrlOpen', ...)` converts a `memospace://auth/callback?...` URL into an in-app `/auth/callback?...` navigation so the existing PKCE callback route handles it.
- `frontend/src/main.jsx` calls `initNativeShell()` only when `isNativeShell()` is true, via dynamic import so the web bundle stays free of native code.
- `frontend/src/utils/nativeBack.js` and `frontend/src/utils/statusBar.js` hold the pure decision functions so they can be unit-tested in Jest.

### OAuth on native

- `frontend/src/utils/nativeOAuth.js` exports `NATIVE_OAUTH_REDIRECT = 'memospace://auth/callback'`, `oauthRedirectTo({ isNative, origin })`, and `buildInAppCallbackPath(callbackUrl, origin)`.
- `SocialAuthButtons.jsx` uses `oauthRedirectTo` for Supabase `redirectTo`; `redirectBrowser(url, { native })` opens `Browser.open({ url })` on native and keeps `window.location.assign(url)` on web.
- Android manifest adds an intent-filter for scheme `memospace`, host `auth`, pathPrefix `/callback`; Capacitor's `App` plugin forwards the URL to `appUrlOpen`.
- Supabase project redirect allowlist must include `memospace://auth/callback` (manual dashboard/config step; no credentials in repo). Existing email + TOTP auth needs no native changes.

### Mobile layout and safe areas

- `frontend/index.html` already has `viewport-fit=cover`, app-capable meta and manifest; reuse it.
- Add safe-area rules in `frontend/src/styles.css` for top inset on app/editor headers and verify the existing mobile bottom nav's `env(safe-area-inset-bottom)`; keep desktop layout unchanged.
- Android `MainActivity`/manifest sets `android:windowSoftInputMode="adjustResize"` so the keyboard resizes the WebView; cleartext is only for the HTTP demo env.

### Assets and native project

- `npx cap add android` generates `frontend/android/`; keep the Gradle wrapper tracked; ignore `build/`, `.gradle/`, `local.properties`, and copied web assets under `android/app/src/main/assets/public/`.
- Use `@capacitor/assets` 4.0.0 with the existing MemoSpace PWA icon (512px maskable) to generate Android icons and splash; dark background `#111315` matches `manifest.webmanifest`.

## What's left to the builder

- Exact Capacitor Android generation output, manifest intent-filter placement and Gradle wrapper files.
- Android build environment installation and the emulator smoke run.
- Whether Google OAuth can be live-verified in this environment; Supabase dashboard redirect allowlist may need the new scheme.

## Open question for review

The only product-level choice is the live-shell model: **the app loads your deployed web app (`CAPACITOR_APP_URL`) so web deployments reflect immediately; it is not an offline bundled APK.** If you want a store-ready bundled offline build later, that is Approach B and a separate plan.
