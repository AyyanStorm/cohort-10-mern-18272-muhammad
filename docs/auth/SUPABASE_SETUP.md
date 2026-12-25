# MemoSpace — Supabase social authentication setup

Status at implementation time: the integration is implemented and tested with stubbed provider
responses, but **no Supabase project exists in this environment and no provider credentials were
provided**. The three social buttons therefore report a clear "not configured yet" message until
the steps below are completed. No credentials were invented and no paid accounts were created.

## Architecture

- **Email/password** remains on MemoSpace's existing Express + MySQL auth (bcrypt, httpOnly JWT
  cookie, password reset, rate limiting, ownership enforcement). Existing users keep working.
- **Google / Facebook** use Supabase Auth through the official `@supabase/supabase-js`
  browser SDK with the PKCE flow.
- `POST /api/auth/supabase` receives the Supabase access token, verifies it server-side against
  `${SUPABASE_URL}/auth/v1/user` using the public anon key (never a service-role key), links or
  creates the MySQL user by the Supabase UUID, and issues the same httpOnly session cookie as
  password login. The temporary Supabase browser session is cleared after the exchange.
- The database stores `supabase_user_id`, `auth_provider`, `avatar_url`, `email_verified_at`;
  Apple private relay addresses (`@privaterelay.appleid.com`) are stored like any other unique
  email. Existing accounts can only be auto-linked when the provider confirms the email.
- RLS: MemoSpace notes live in **MySQL**, which has no Postgres row-level security. Notes remain
  protected by server-side ownership clauses on every API query. `supabase-rls.sql` is a prepared
  reference policy for a future Supabase-hosted database; it is not applied and not required for
  the current MySQL deployment.

## 1. Create the Supabase project (manual)

1. Sign in at <https://supabase.com/dashboard> and create a project (free tier is sufficient).
2. Wait for provisioning, then open **Project Settings → API**:
   <https://supabase.com/dashboard/project/_/settings/api>
3. Copy:
   - **Project URL** (for example `https://<project-ref>.supabase.co`) → both `SUPABASE_URL` and
     `VITE_SUPABASE_URL`.
   - **anon / publishable key** → both `SUPABASE_ANON_KEY` and `VITE_SUPABASE_ANON_KEY`.
   - Do **not** copy or configure the `service_role` key anywhere in this app.

## 2. Configure redirect URLs in Supabase (manual)

Open **Authentication → URL Configuration**:
<https://supabase.com/dashboard/project/_/auth/url-configuration>

- **Site URL**: production app URL (for the current demo stack:
  `http://169.58.108.61:8200`; for local dev: `http://localhost:5173`).
- **Redirect URLs** — add all that apply:
  - `http://localhost:5173/auth/callback`
  - `http://169.58.108.61:8200/auth/callback`
  - `https://<your-production-domain>/auth/callback`

The app calls `signInWithOAuth({ options: { redirectTo: '<origin>/auth/callback' } })`. If a URL
is not on this allow-list Supabase falls back to the Site URL and sign-in will land on the wrong
page. Use HTTPS callback URLs in production; if Supabase refuses a plain-HTTP public callback for
the demo IP, test through an HTTPS tunnel or the production domain instead. The Android app uses
the same `<origin>/auth/callback?native=1` URL and relays the result to `memospace://auth/callback`,
so no extra custom-scheme entry is required in the Supabase allowlist.

Provider callback URL used in Google/Meta/Apple dashboards is always:

```
https://<project-ref>.supabase.co/auth/v1/callback
```

It is also shown on each provider page in **Authentication → Sign In / Providers**
(<https://supabase.com/dashboard/project/_/auth/providers>). For a local Supabase CLI stack it is
`http://127.0.0.1:54321/auth/v1/callback`.

## 3. Google OAuth (manual)

Reference: <https://supabase.com/docs/guides/auth/social-login/auth-google>

1. Open <https://console.cloud.google.com/auth/clients> (create a Google Cloud project and
   configure the OAuth consent screen / Branding first if prompted).
2. **Create credentials / Create client → OAuth client ID → Web application**.
3. **Authorized redirect URIs** (required):
   `https://<project-ref>.supabase.co/auth/v1/callback` — no trailing slash.
4. **Authorized JavaScript origins** are **not required** for this Supabase server-side redirect
   flow. If you add any, Google only accepts HTTPS origins (for example
   `https://<your-production-domain>`) or `http://localhost:5173`; it rejects plain HTTP public
   URLs and raw IP addresses such as `http://169.58.108.61:8200`. Do not add the demo IP here.
5. Ensure scopes `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` are configured
   under **Data Access** at <https://console.cloud.google.com/auth/scopes>. While the app's
   publishing status is **Testing**, add each test Google account under **Audience → Test users**;
   publish/verify the app when ready for public users.
6. Copy **Client ID** and **Client secret** into Supabase **Authentication → Providers → Google**,
   enable it and save: <https://supabase.com/dashboard/project/_/auth/providers?provider=Google>.

## 4. Facebook OAuth (manual)

Reference: <https://supabase.com/docs/guides/auth/social-login/auth-facebook>

1. Open <https://developers.facebook.com/> → **My Apps → Create App**.
2. Add the **Facebook Login** product.
3. In **Facebook Login → Settings**, add **Valid OAuth Redirect URIs**:
   `https://<project-ref>.supabase.co/auth/v1/callback` (no trailing slash).
4. In **Use Cases → Authentication and Account Creation**, ensure `public_profile` and `email` are
   **Ready for testing** (the `email` permission is required for Supabase Auth).
5. Under **App Settings → Basic**, copy the **App ID** and **App Secret**.
6. Paste them into Supabase **Authentication → Providers → Facebook**, enable and save:
   <https://supabase.com/dashboard/project/_/auth/providers?provider=Facebook>.
7. While the Meta app is in Development mode only app testers can sign in; switch it to Live
   after Meta's review when ready for public users. Do not submit legal/review agreements
   without your own account owner present.

## 5. Apple OAuth (manual, paid developer program required)

Reference: <https://supabase.com/docs/guides/auth/social-login/auth-apple>

Apple Sign In requires an Apple Developer Program membership (paid, yearly). No paid account or
subscription was created on your behalf. If you do not have one, leave Apple pending; the button
will show the provider-not-configured error until this is done.

1. In <https://developer.apple.com/account/resources/identifiers/list> create an **App ID**
   (for example `com.memospace.app`) and enable **Sign in with Apple**.
2. Create a **Services ID** (for example `com.memospace.app.web`) attached to that App ID; enable
   **Sign in with Apple → Configure**:
   - Domains: `<project-ref>.supabase.co`
   - Return URLs: `https://<project-ref>.supabase.co/auth/v1/callback`
3. Note your **Team ID** (top-right of the developer account) and create a **Key** with
   **Sign in with Apple** enabled; download the `AuthKey_XXXXXXXXXX.p8` file once and store it
   securely. Note the **Key ID**.
4. In Supabase **Authentication → Providers → Apple**
   (<https://supabase.com/dashboard/project/_/auth/providers?provider=Apple>):
   - **Client IDs**: Services ID (must be first for web OAuth).
   - **Team ID**, **Key ID**, and generate/paste the client secret from the `.p8` key.
   - Enable and save.
5. Apple requires regenerating the Apple client secret at least every **6 months**; set a
   reminder and keep the `.p8` file safe.
6. Supabase's web OAuth flow does not receive Apple's full name (only email / private relay
   address). MemoSpace falls back to the email local part as the display name in that case.

Apple private relay: when a user chooses "Hide My Email", Supabase returns
`...@privaterelay.appleid.com`. MemoSpace stores that address as the account email; it is unique
and works normally for login. No verification email is sent to a relay address; link the
Supabase user instead.

## 6. Local environment

Add to the gitignored `.env` (placeholders are documented in `.env.example`):

```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon-or-publishable-key>
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-or-publishable-key>
REQUIRE_EMAIL_VERIFICATION=false
EMAIL_VERIFICATION_TTL_MINUTES=1440
SMTP_URL=<your SMTP URL for verification/reset emails>
MAIL_FROM=Notes <onboarding@resend.dev>
```

Host dev: put `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `frontend/.env.local` or export
them before `npm run dev`; put `SUPABASE_URL` / `SUPABASE_ANON_KEY` in `backend/.env` or export
them before `npm run dev`. Container demo: add all four to the root `.env` and rebuild
(`docker compose --profile app up -d --build backend frontend`) because Vite bakes `VITE_*` at
build time.

Dependency: `@supabase/supabase-js` was added to `frontend/package.json` (official SDK). The
backend uses Node's built-in `fetch` against Supabase's documented `/auth/v1/user` endpoint, so
no extra backend dependency or service-role key is needed.

## 7. Verify

1. Restart the backend and rebuild the frontend after adding env values.
2. Open `/login` or `/signup`; the Google/Facebook buttons should redirect to the provider.
3. After consent, the browser returns to `/auth/callback`, exchanges the code, calls
   `POST /api/auth/supabase`, and lands on `/` with a `token` cookie (`HttpOnly`, `SameSite=Strict`,
   `Path=/api`).
4. Check MySQL: `SELECT id,email,supabase_user_id,auth_provider,avatar_url,email_verified_at FROM users WHERE supabase_user_id IS NOT NULL;`
5. Log out and repeat with a second account of the same provider; a returning user must map to the
   same `users.id`. An existing password account with the same verified email is linked once.
6. Add the redirect URLs to Supabase before testing, or you will be sent to the Site URL instead.

## 8. Email verification

- `POST /api/auth/signup` sends a verification link (`/verify-email?token=...`, 24h by default)
  when SMTP is configured; without SMTP the link is logged locally like password-reset links.
- `POST /api/auth/verify-email` verifies the token; `/verify-email` renders the result page.
- `POST /api/auth/resend-verification` always returns the same generic message (no account
  enumeration) and resends to unverified accounts. The profile page exposes this button when
  `email_verified` is false.
- Existing password accounts are grandfathered as verified by migration 12.
- `REQUIRE_EMAIL_VERIFICATION=true` blocks password login (HTTP 403 `EMAIL_NOT_VERIFIED`) until
  the address is verified. It defaults to `false` so the existing demo/signup flow is not broken
  while Resend/SMTP delivery to arbitrary recipients is restricted to a verified sending domain.

## 9. RLS / security policies

MySQL does not have Postgres RLS, so the running app enforces ownership in the API/repository
layer (`WHERE user_id = ?` on every note/tag/folder query and socket rooms scoped by user id).
`supabase-rls.sql` contains ready-to-apply policies if notes are ever moved to Supabase Postgres;
do not apply it to the MySQL database.
