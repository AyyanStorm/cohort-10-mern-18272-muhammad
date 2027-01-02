# MemoSpace Hybrid Mobile App (Android / Capacitor)

MemoSpace's mobile app is a Capacitor **live/remote shell**: the WebView loads your deployed MemoSpace origin (or Vite while developing), so the existing React app, `/api`, cookies, Socket.IO, 2FA, offline store and appearance keep working unchanged.

- **While developing**, Vite hot reload updates the running app when you save a file.
- **After deploying**, the installed app picks up the new web build on resume/foreground by checking `/version.txt` (no APK rebuild needed).
- **If the hosted origin is unreachable**, Capacitor shows the bundled `frontend/public/offline.html` page instead of a blank WebView.

Native shell/plugin/config changes still require rebuilding the APK. Web UI changes do not.

## Prerequisites

- Node.js **22 or newer** (this repo uses Node 22; Capacitor 8.7.2 is pinned because Capacitor 9 requires Node >= 24).
- For Android build/run only: JDK and Android SDK/platform-tools/build-tools. Check the exact versions required by the generated project:

```bash
npm --prefix frontend run build
cd frontend && npx cap doctor
cat android/variables.gradle   # minSdkVersion / compileSdkVersion / targetSdkVersion
```

- Android Studio emulator or a physical Android device on the same network.
- The current Linux host used for web development has no `java`, `adb` or `gradle`; install the toolchain (or run on a machine with Android Studio) before the APK steps below.

## Configuration (local `.env` only)

Add these to the repo-root `.env` (never commit `.env`, real credentials or your real server address; `.env.example` has comments/placeholders):

```dotenv
# Deployed live shell origin (required for mobile:sync unless CAPACITOR_SERVER_URL is set)
CAPACITOR_APP_URL=https://your-domain.example

# Optional dev override (usually set automatically by mobile:live)
CAPACITOR_SERVER_URL=

# Host dev API proxy target used by Vite when developing locally
VITE_API_PROXY_TARGET=http://localhost:5000
```

- Use **HTTPS** for a real-device/deployed origin: login credentials and cookies must not travel over public plain HTTP. `Secure` cookies are not stored over `http://`.
- HTTP is only for emulator/LAN dev URLs and temporary demo builds. Debug Android builds allow cleartext traffic (`android/app/src/debug/AndroidManifest.xml`); release builds stay HTTPS-only.
- `CAPACITOR_APP_URL` has no hardcoded default. `mobile:sync`/`mobile:run` refuse to run without a valid URL.

## Development: live reload

1. Start the backend if you need real API data (host dev: `docker compose up -d db` then `npm --prefix backend run dev`; or use the containerised demo).
2. Start Vite on all interfaces:

```bash
npm --prefix frontend run dev:mobile
```

3. In a second terminal, launch the app against Vite:

```bash
# Android emulator (10.0.2.2 is the host loopback from the emulator)
CAPACITOR_SERVER_URL=http://10.0.2.2:5173 npm --prefix frontend run mobile:android

# Physical device on the same network (use your host's LAN IPv4)
CAPACITOR_SERVER_URL=http://<host-lan-ip>:5173 npm --prefix frontend run mobile:android
```

Or let the helper start Vite and pick the device URL:

```bash
npm --prefix frontend run mobile:live          # emulator default http://10.0.2.2:5173
npm --prefix frontend run mobile:live -- --device   # host LAN IPv4 for a physical phone
```

The helper prints the device-reachable URL and stops Vite on exit. Make sure port `5173` is reachable from the device/emulator (firewall/host networking) and that Vite is proxying `/api` to your backend via `VITE_API_PROXY_TARGET`. Save any frontend file and confirm the app updates without reinstalling.

> `cap sync` bakes `server.url` into the app. Switching between the Vite dev URL and the deployed `CAPACITOR_APP_URL` requires re-running `mobile:sync`/`mobile:android`.

## Deployed live shell and change reflection

Set `CAPACITOR_APP_URL` to your hosted MemoSpace origin (HTTPS for real devices), then:

```bash
npm --prefix frontend run mobile:sync
npm --prefix frontend run mobile:android
```

How updates reflect:

- The WebView loads the hosted origin, so any web deploy is visible there directly.
- At boot, the app reads `/version.txt` (`cache: 'no-store'`). On Capacitor app resume (`appStateChange`), browser foreground (`visibilitychange`), network recovery (`online`) and every 30 seconds while open, it checks again; if a valid, different value appears, it reloads once and updates its baseline. Network errors, 404s, invalid/HTML responses and repeated events never loop. Active typing (input/textarea/contenteditable) and open modals defer the reload to the next tick so edits are not interrupted.
- **No APK rebuild for web changes:** UI, JS, CSS, routing and backend changes ship to the hosted origin and reach an already-installed live-shell APK automatically through the version watcher. Rebuild/reinstall is only needed when native Android code, plugins, permissions or `capacitor.config` server URL change (for example adding the local-notifications plugin).
- `frontend/vite.config.js` emits `dist/version.txt` on local builds (`BUILD_REF` or `local` plus a timestamp); `frontend/Dockerfile` also writes `/version.txt` (`BUILD_REF` + timestamp) for the container.
- **Cache rules required for auto-reload to show the new build:** nginx serves `/version.txt` with `Cache-Control: no-store` and returns a real 404 for a missing file (`try_files $uri =404`); `index.html` stays uncached (`no-store, must-revalidate`). The PWA service worker excludes `/version.txt` and `/index.html` from caching (network-only) and activates new versions with `skipWaiting()` + `clients.clientsClaim()`.
- **Deployment order:** the hosted web build must contain the native-shell code (live version watcher, native back/status handling, OAuth deep-link handling) before the APK can behave natively. Deploy the branch build to the target origin before smoke-testing the APK.

The Vite build output includes `offline.html` (from `frontend/public/offline.html`), which Capacitor serves via `server.errorPath: 'offline.html'` when the remote origin cannot be reached.

## Android shell behaviour

- **Back button:** closes an open dialog/sheet/mobile sidebar/profile menu first (synthetic Escape, verified for each overlay selector), then goes back in history, then exits only at the root.
- **Status bar:** icon style follows the light/dark theme; `StatusBar.setBackgroundColor` is best-effort because Android 15+ is edge-to-edge, so the web page paints its background behind the status bar (`html`/`body` and the mobile safe-area rules in `frontend/src/styles.css`).
- **Safe areas / keyboard:** mobile shell uses `env(safe-area-inset-top)` and the existing bottom-nav `env(safe-area-inset-bottom)`; `android:windowSoftInputMode="adjustResize"` lets the keyboard resize the WebView.
- **Splash / icon:** MemoSpace mark on `#111315`; source assets live in `frontend/assets/` (1024px icons, 2732px splash) and are generated with `@capacitor/assets`.

### Google OAuth on native

- On native, "Continue with Google" opens the system browser (Chrome Custom Tabs via `@capacitor/browser`) with `redirectTo: <origin>/auth/callback?native=1`. Supabase only needs the existing web `/auth/callback` allowlist entry. When the browser lands on the callback, the web page immediately relays the OAuth code/error to `memospace://auth/callback?...`; the app handles `appUrlOpen` and navigates to the existing in-app `/auth/callback` route, where the WebView's stored PKCE verifier exchanges the code as usual. Cancelling or an error callback shows the existing AuthCallback message.
- **Supabase config:** use the same redirect URL configuration as web (`<origin>/auth/callback` and localhost); adding `memospace://auth/callback` directly is optional and not required by this relay flow. Do not put credentials in the repo; if the provider/allowlist blocks live verification, report the exact error rather than claiming success.
- **Build-time Supabase env:** local `npm run build` / `npm run dev` now read the repo-root `.env` (`envDir` in `vite.config.js`), so `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` must be in the gitignored root `.env` for local builds; only `VITE_*` values are exposed to the bundle. Docker builds keep using their `VITE_*` build args.
- **Security note:** a custom URL scheme can be claimed by another app. That is acceptable for this demo because the PKCE verifier never leaves the WebView, so an intercepted `code` is useless alone. A store release should move to verified Android App Links over HTTPS.

### Notifications on native

- Native uses `@capacitor/local-notifications` so alerts appear in the Android notification tray without Firebase/FCM credentials. A "Phone notifications" toggle in Notifications → Preferences stores `pushEnabled` in the existing `notification_preferences.push_enabled` column.
- On a fresh install the app asks for notification permission once and turns the preference on if granted; if denied, the toggle requests permission again. Android 13+ `POST_NOTIFICATIONS` is declared by the plugin, and `SCHEDULE_EXACT_ALARM` is merged into the manifest (exact alarms are used only when the system setting is already granted; otherwise reminders schedule as inexact alarms so they still fire).
- Active reminders are scheduled locally on launch, when the preference changes, on resume, and after reminder create/edit/pause/delete/snooze. Each reminder schedules up to 16 upcoming occurrences (repeating rules mirror the server), and all pending `memospace-reminder` notifications are replaced atomically on each sync. Quiet hours are skipped for local alerts.
- Realtime `notification:new` events show an immediate tray notification while the app is open (for example due-task alerts and summaries); reminder events skip the immediate alert when that reminder is already scheduled locally to avoid double notifications, then resync the next occurrence.
- Tapping a notification opens `/notifications`. Local scheduling is device-local: task/summary alerts generated while the app is fully killed still need a server push provider (FCM), which is not configured. Rebuilding the APK is required after adding a native plugin (`npm --prefix frontend run mobile:sync` then `./gradlew assembleDebug`).

## Build and install an APK (requires Android toolchain)

```bash
npm --prefix frontend run mobile:sync
cd frontend/android
./gradlew assembleDebug
# APK: frontend/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

On a host without JDK/Android SDK these Gradle/adb steps cannot run; install the toolchain first (or use Android Studio). Do not treat the Android smoke checks as verified until `adb devices` shows a booted emulator/device and the APK installs.

## Mobile scripts

| Script | Purpose |
|---|---|
| `node frontend/scripts/mobile.mjs --help` | Show commands and configuration notes |
| `npm --prefix frontend run dev:mobile` | Vite dev server bound to `0.0.0.0:5173` with HMR |
| `npm --prefix frontend run mobile:sync` | Validate URL, build `dist` if missing, run `cap sync android` |
| `npm --prefix frontend run mobile:android` | `sync`, then `cap run android` |
| `npm --prefix frontend run mobile:live [-- --device]` | Start Vite, sync/run Android against it, clean up on exit |

`frontend/scripts/mobile.mjs` reads only `CAPACITOR_SERVER_URL`, `CAPACITOR_APP_URL` and `VITE_API_PROXY_TARGET` from the repo-root `.env` (environment variables win) and never prints `.env` contents.

## Troubleshooting

- **App shows "Can't reach MemoSpace":** the hosted origin or Vite URL is unreachable from the device. Check the phone/emulator network, that the host/port is reachable, and HTTPS certificate validity for a real domain. Airplane mode + relaunch should show `offline.html`.
- **Live reload does not connect from the emulator:** use `http://10.0.2.2:5173` (not `localhost`, which resolves to the emulator itself). For a physical phone use the host LAN IPv4 and check the firewall/LAN isolation for port 5173.
- **App still shows old build after a deploy:** confirm `GET /version.txt` returns a single valid line (not HTML), is served `no-store`, and background/resume the app; ensure the service worker updated (old caches are deleted on activation).
- **`java`/`gradle`/`adb` not found:** toolchain is missing or `JAVA_HOME`/`ANDROID_HOME` are unset. Check `npx cap doctor` and `frontend/android/variables.gradle`.
- **OAuth returns to site in browser instead of app:** the system browser should show a brief "Returning to MemoSpace" page and open the app via `memospace://auth/callback?...`; if it stays in the browser, tap "Open MemoSpace". Verify the Android manifest intent-filter is present and that `<origin>/auth/callback` is allowlisted in Supabase.
- **Google button says "Social sign-in is not configured":** the built bundle is missing `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`. Put them in the repo-root `.env` (or Docker build args), rebuild the frontend, and redeploy; verify the bundle contains the Supabase project URL.
