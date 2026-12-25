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
3. Deployed live shell: the WebView loads the hosted MemoSpace origin (`CAPACITOR_APP_URL`, required, no hardcoded default), so every deployed web change reflects in the app. A `/version.txt` check on app resume/foreground reloads the WebView once when the deployed build changes.
4. When the hosted origin is unreachable, show a bundled `offline.html` through Capacitor `server.errorPath` instead of a blank WebView.
5. Native UX: Android back button closes open dialogs/overlays first, then navigates back, then exits; status bar icon style follows the light/dark theme (with the page painting behind it on Android 15+ edge-to-edge); splash screen uses the MemoSpace dark identity; safe-area padding for notches/gesture bars; keyboard resizes the WebView.
6. Existing authentication works natively: email/password, TOTP 2FA and Google OAuth. OAuth opens in the system browser (Chrome Custom Tabs via `@capacitor/browser`) and returns through the existing web callback relay into a custom-scheme deep link into the existing `/auth/callback` route.
7. No backend schema or API changes; same-origin API and httpOnly cookie behaviour stays intact because the WebView loads the hosted origin.

## Non-goals

- Bundled offline APK that serves `dist` locally. That needs cross-origin auth/cookie work (`SameSite=None; Secure`, HTTPS, CORS) and would require a native rebuild for every UI change; it stays a separate future option.
- iOS build/signing (no macOS/Xcode here). The Capacitor config stays iOS-ready; adding `ios/` and building is a later task.
- Play Store/internal-track signing, store listing and release automation.
- Native push notifications, native share target and app-store packaging of the PWA share target.
- Native WebView offline shell: if the hosted URL is unreachable, the app shows `offline.html` instead of stale content.

## Constraints and environment facts

- Host: Linux, Node `v22.23.2`, npm `10.9.8`; Capacitor packages pinned to `8.7.2` (`core`/`cli`/`android`) and plugins `app` 8.1.3, `status-bar` 8.0.5, `splash-screen` 8.0.3, `browser` 8.0.6; `@capacitor/assets` `4.0.0`. Capacitor 9.x requires Node >=24, so 8.7.2 is pinned to keep the repo's Node 22 toolchain/CI working; install with `--save-exact`.
- **Host currently has no `java`, `adb` or `gradle`.** Android build/emulator verification requires JDK + Android SDK command-line tools; derive the exact JDK/platform/build-tools requirements from `npx cap doctor` and the generated `frontend/android/variables.gradle` rather than assuming version numbers. Web-side tasks and unit tests can be verified here in the meantime.
- **Transport security:** login credentials and cookies must not travel over plain HTTP to a public address. HTTP is allowed only for emulator/LAN dev URLs (and a temporary HTTP demo); the deployed origin used by a real device should be HTTPS with TLS. Cookie `Secure` flags must match the transport (`Secure` cookies are not stored over `http://`). If the demo origin is HTTP, state this in the PR.
- The web app is served behind nginx with `/api/` and `/api/socket.io/` proxied to the backend on the same origin. `frontend/Dockerfile` already writes `/version.txt` (`BUILD_REF timestamp`) and nginx serves it with `Cache-Control: no-store`; `index.html` is no-store and hashed assets are immutable.
- **Do not commit a real server IP/domain in source, tests or new docs.** Use placeholders such as `https://notes.example.com` or `http://192.0.2.10:8200`; the real `CAPACITOR_APP_URL` lives only in gitignored local `.env`.
- Repo rules apply: work on a `feat/*` branch cut from `origin/develop`, PRs target `develop`, never commit/push on `develop`/`main`, never merge automatically, no secrets in source; `.env` is local and `.env.example` is the only committed env file.
- Existing responsive design is already audited at 390/768/1024/1440/1920 px; mobile bottom nav is mobile-only; the desktop sidebar stays unchanged.

## Approaches considered

### A — Capacitor hybrid shell in live/remote mode (chosen)

The Capacitor Android shell loads the deployed MemoSpace web origin (`server.url` from env). Relative `/api` calls hit nginx on the same origin, so cookies, Socket.IO, offline store, 2FA and appearance all work unchanged. Dev mode points `server.url` at Vite `:5173` for hot reload. A version watcher reloads on app resume when `/version.txt` changes; if the origin is unreachable Capacitor displays bundled `offline.html`. Native-only work is limited to shell polish and OAuth deep-link handling.

**Important dependency:** the APK only displays what the hosted origin serves. The hosted web build must contain the native-shell code (Tasks 2, 3, 6 in the plan) before the APK can behave natively; deploy the branch build to the target origin before the Android smoke test.

Trade-off: the WebView needs network access to load the hosted app (and the PWA service worker still needs HTTPS/localhost, so HTTP demo has no app-shell cache). Web deployments reflect immediately; native-plugin/config changes still need an APK rebuild.

### B — Capacitor with bundled `dist` (not chosen)

Fully self-contained APK and works offline, but bundled local origin cannot call relative `/api`; it needs an absolute API URL, CORS allowlist and `SameSite=None; Secure` cookies over HTTPS (not possible on plain-HTTP demo), plus a native rebuild for every UI change — directly against the "changes must reflect" requirement. Deferred as a future store/offline flavor.

### C — React Native / Expo rewrite (not chosen)

Would duplicate the whole feature set (notes, editor, databases, tasks, realtime, sharing, admin, 2FA, appearance, offline store) and would not reflect web changes at all. Rejected.

## Design details

### Config, offline page and scripts

- `frontend/src/utils/mobileConfig.js` exports `resolveMobileConfig(env = process.env)`:
  - always returns `appId: 'com.memospace.app'`, `appName: 'MemoSpace'`, `webDir: 'dist'`;
  - if `CAPACITOR_SERVER_URL` (dev live reload) or `CAPACITOR_APP_URL` (deployed live shell) is set, validates it is `http://` or `https://`, strips a trailing slash and adds `server: { url, cleartext: url.startsWith('http://'), errorPath: 'offline.html' }`;
  - throws `Invalid Capacitor URL: expected http:// or https://` for any other scheme so a bad env cannot silently break the build; no URL => base config with no `server` block (the CLI scripts refuse to sync without a URL, so a shell with no backend cannot be built by accident).
- `frontend/capacitor.config.js` default-exports `resolveMobileConfig(process.env)` plus SplashScreen plugin defaults (`launchShowDuration: 600`, `backgroundColor: '#111315'`, `showSpinner: false`). If the Capacitor CLI cannot load the ESM resolver from `src/`, keep a CLI-loadable CommonJS/ESM resolver (e.g. `frontend/scripts/mobileConfig.cjs`) re-exported for Jest rather than forcing a module-type change; verify the generated `android/app/src/main/assets/capacitor.config.json`.
- `frontend/public/offline.html`: self-contained inline CSS, no external requests, dark `#111315` background, MemoSpace name and message "Can't reach MemoSpace. Check your connection, then close and reopen the app." Vite copies it into `dist/`.
- `frontend/scripts/mobile.mjs` loads only allowlisted keys from repo-root `.env` (`CAPACITOR_SERVER_URL`, `CAPACITOR_APP_URL`, `VITE_API_PROXY_TARGET`; never prints values; environment wins), ensures `dist/index.html` exists (builds if missing), and supports `sync`, `run`, `live`, `--help`:
  - `sync` requires a valid live URL and runs `npx cap sync android`;
  - `run` syncs then runs `npx cap run android`;
  - `live` starts Vite on `0.0.0.0:5173`, selects `CAPACITOR_SERVER_URL` or default `http://10.0.2.2:5173` for emulator (with `--device` to select the host LAN IPv4), prints the device-reachable URL and cleans up on SIGINT/SIGTERM. Notes that switching dev vs deployed URL requires a re-sync.
- npm scripts: `dev:mobile`, `mobile:sync`, `mobile:android`, `mobile:live`.
- No backend or database changes.

### Live change reflection and cache rules

1. **Development**: `npm --prefix frontend run dev:mobile` starts Vite with HMR on `0.0.0.0:5173`; `CAPACITOR_SERVER_URL=http://10.0.2.2:5173 npm --prefix frontend run mobile:android` (emulator) or the host LAN IP for a physical device points the WebView at Vite. Editing a file triggers HMR in the app. Vite proxy forwards `/api` and `/api/socket.io` (with `ws: true`) to `VITE_API_PROXY_TARGET` (default `http://localhost:5000`; local demo value in gitignored `.env`).
2. **Deployed**: the app points at `CAPACITOR_APP_URL`. `frontend/src/utils/liveVersion.js` captures `/version.txt` at shell boot (only if `res.ok` and valid) and checks it on Capacitor `appStateChange` (active) and browser `visibilitychange` (visible). Valid values match `/^[A-Za-z0-9._:+ -]{1,128}$/` (so an SPA fallback returning `index.html` with 200 is rejected); if a valid value differs from the boot baseline, reload once and update the baseline. Network errors/404s/HTML are ignored; in-flight checks are de-duplicated; no `setInterval`.
3. **Build version**: Vite config adds a plugin with `apply: 'build'` and `closeBundle` writing `dist/version.txt` with `${process.env.BUILD_REF || 'local'}-${Date.now().toString(36)}`. Docker/nginx continues writing its own version at container build.
4. **Cache safety**: nginx must serve `location = /version.txt` with `Cache-Control: no-store` and `try_files $uri =404` so a missing file is 404, not the SPA fallback; `index.html` stays no-store. The PWA service worker must exclude `/version.txt` and `index.html` from precache/runtime caching (network-only) and activate new versions (`skipWaiting` + `clientsClaim` or equivalent). Without these, an auto-reload can show the old build.

### Native shell

- `frontend/src/utils/nativePlatform.js`: `isNativeShell(win = window)` checks `win.Capacitor?.isNativePlatform?.() === true` (keeps web tests free of native imports).
- `frontend/src/utils/nativeBack.js`: `OVERLAY_SELECTOR = '[role="dialog"], .mobile-bottom-nav__scrim, .sidebar--open, .profile-menu__panel'` and `decideAndroidBack({ hasOverlay, canGoBack, historyLength })`. Every selector must actually close on Escape (audit components and add handlers/tests where missing); `.sidebar--open` must match only the mobile drawer, never the persistent desktop sidebar.
- `frontend/src/utils/statusBar.js`: maps theme to `{ style: 'DARK' | 'LIGHT', color: '#111315' | '#F5F3EE' }` (`light` => LIGHT; default DARK).
- `frontend/src/utils/nativeShell.js`: `initNativeShell()` dynamically imports `@capacitor/app`, `@capacitor/status-bar` and `@capacitor/splash-screen`; no-ops on web.
  - Back button: `close-overlay` dispatches a synthetic `Escape` on `document`; `history-back` calls `window.history.back()`; `exit-app` calls `App.exitApp()`.
  - Status bar: always calls `StatusBar.setStyle`; calls `StatusBar.setBackgroundColor` in try/catch as best effort because it has no effect on Android 15+ edge-to-edge; the page itself must paint behind the status bar. Re-applied on the existing `memospace:theme-changed` event (verify/dispatch it where theme is applied).
  - Splash: hides after listeners attach.
  - Version watcher: runs on resume and foreground.
  - Deep link: `App.addListener('appUrlOpen', ...)` converts `memospace://auth/callback?...` into an in-app `/auth/callback?...` navigation so the existing PKCE callback route handles it.
- `frontend/src/main.jsx` calls `initNativeShell()` only when `isNativeShell()` is true via dynamic import, keeping the web bundle free of native code.

### OAuth on native

- `frontend/src/utils/nativeOAuth.js` exports `NATIVE_OAUTH_REDIRECT = 'memospace://auth/callback'`, `oauthRedirectTo({ isNative, origin })` (native returns `<origin>/auth/callback?native=1`, web returns `<origin>/auth/callback`), `buildNativeRelayUrl(search)` (strips the marker and builds the custom-scheme deep link) and `buildInAppCallbackPath(callbackUrl)` (single param; caller applies `window.location.origin`).
- `SocialAuthButtons.jsx` uses `oauthRedirectTo` for Supabase `redirectTo`; `redirectBrowser(url, { native })` opens `Browser.open({ url })` on native and keeps `window.location.assign(url)` on web.
- Android manifest adds an intent-filter for scheme `memospace`, host `auth`, pathPrefix `/callback`; `App` plugin forwards URL to `appUrlOpen`; native shell calls `Browser.close()` best-effort in try/catch before navigating.
- Supabase only needs the existing web redirect allowlist entry (`<origin>/auth/callback`): the system-browser callback renders `AuthCallback`, detects `?native=1` outside the native shell, and relays the code/error to `memospace://auth/callback?...` (showing a manual “Open MemoSpace” link as fallback). No custom-scheme allowlist entry is required. Email + TOTP auth needs no native changes.
- Security note: custom schemes can be claimed by other apps; acceptable here because the PKCE verifier never leaves the WebView, so an intercepted `code` is useless alone. Store release should move to verified Android App Links over HTTPS.

### Mobile layout, safe areas and status bar

- `frontend/index.html` already has `viewport-fit=cover`, app-capable meta and manifest; reuse it.
- `frontend/src/styles.css` gets a clearly commented `/* Hybrid mobile shell */` section in mobile media-query scope: top safe-area inset on app/editor shells (desktop spacing unchanged), existing mobile bottom nav `env(safe-area-inset-bottom)` verified, page background (`html`/`body`/header) extends behind status bar in both themes for Android 15+ edge-to-edge. On an Android 15+ emulator, verify `env(safe-area-inset-top)` is non-zero in the WebView; if zero, record it and fall back to a native-only CSS variable set from `nativeShell.js`.
- `overscroll-behavior-y: none` only if it does not break existing scroll containers; verify pages at 390x844 and 1440x900.
- Android manifest sets `android:windowSoftInputMode="adjustResize"` on the main activity; cleartext only for HTTP dev/demo URLs.
- App label `MemoSpace`.

### Assets and native project

- `npx cap add android` (after `npm run build`; `webDir` must exist) generates `frontend/android/`; review Capacitor's generated `android/.gitignore` and add only missing root ignores (`.gradle/`, `build/`, `app/build/`, `local.properties`, `app/src/main/assets/public/`, generated `app/src/main/assets/capacitor.config.json`); keep Gradle wrapper tracked.
- `@capacitor/assets` 4.0.0 source files in `frontend/assets/`: `icon-only.png`, `icon-foreground.png`, `icon-background.png` (>=1024x1024) and `splash.png`, `splash-dark.png` (>=2732x2732). Re-export the existing MemoSpace logo at those sizes (the 512px PWA asset is too small; no new third-party art), background `#111315`, then `npx capacitor-assets generate --android` and verify mipmap/splash resources.

## What's left to the builder

- Exact Capacitor Android generation output, manifest intent-filter placement and Gradle wrapper files.
- Toolchain requirements from `npx cap doctor` / generated `android/variables.gradle`, installation and emulator smoke run (including Android 15+ edge-to-edge).
- Whether Google OAuth can be live-verified in this environment; Supabase dashboard redirect allowlist may need the new scheme.
- Actual service-worker implementation details found in the repo and any Escape handlers added during the overlay audit.

## Open question for review

The only product-level choice is the live-shell model: **the app loads your deployed web app (`CAPACITOR_APP_URL`, required) so web deployments reflect immediately; it is not an offline bundled APK.** For real-device login, the deployed origin should be HTTPS because credentials/cookies must not travel over public plain HTTP. If you want a store-ready bundled offline build later, that is Approach B and a separate plan.
