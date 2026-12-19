# Notifications and reminders (P1.2)

Phase 1 notification foundation for MemoSpace (roadmap P1.2, PRD decision Q9).
Everything here is per-user and private: every query is scoped by the authenticated
`user_id`, and reminders may only link to tasks/notes the same user owns.

## What shipped

- **Notification center** at `/notifications` with Inbox (All / Unread / Read),
  Reminders (Upcoming / Paused) and Preferences tabs. The header bell on Notes,
  Tasks and Profile shows the live unread count; the sidebar links to the center.
- **Reminders** for tasks, notes or standalone: title, message, wall-clock time in
  an IANA timezone, repeat rules (`none`, `daily`, `weekly`, `monthly`, `weekdays`),
  optional repeat-until date, and per-reminder delivery channels (`in_app`,
  `browser`, `email`).
- **Real-time delivery** of in-app notifications over the existing Socket.IO
  connection (`notification:new`, sent with `emitToUser`), plus list/unread-count
  endpoints for load and polling fallback.
- **Automatic task alerts** (opt-in): due today, due tomorrow and overdue, deduped
  per task per local day. **Daily and weekly task summaries** (opt-in) use the
  user's timezone and summary time, deduped per local day / ISO week.
- **Quiet hours** (opt-in with start/end in the user's timezone): browser and email
  deliveries are recorded as `quiet_hours` instead of being sent; the in-app record
  is still kept.
- **Read state, mark-all-read and snooze** (10 minutes, 1 hour, 4 hours or 1 day).
  Snoozing records the reminder again at the snooze time; snoozing an automatic task
  notification creates a standalone reminder from it.
- **Browser Web Notifications** are opt-in per user (explicit permission prompt when
  toggling on). A minimal service worker at `/notification-sw.js` handles click
  focus. Quiet hours and per-reminder channel selection are honoured server-side:
  only notifications with a `browser` delivery in `dispatched` state are shown.
- **Email reminder path** is built (template, job handler, delivery status) but
  stays **blocked** (`blocked_unverified`) until a sender domain is verified. Set
  `EMAIL_NOTIFICATIONS_ENABLED=true` after verifying `MAIL_FROM` and queued email
  jobs deliver automatically. No real email was sent in this phase because the
  sender domain is not verified yet.

## Data model (migration 15)

`backend/db/migrations/20260101000015_add_reminders_and_notifications.js` adds:

- `notification_preferences` — one row per user (created on demand with defaults;
  the migration backfills existing users): channel switches, quiet hours, timezone,
  task-alert/summary switches and summary time.
- `reminders` — owner, optional `task_id` / `note_id` (`SET NULL` if the target is
  deleted), title/message, `remind_at` (UTC), `timezone`, repeat rule/until,
  JSON channels, active flag, last-fired time.
- `notifications` — owner, optional reminder/task/note links, type, title, body,
  JSON metadata, read/snoozed times, unique `(user_id, dedupe_key)` for automatic
  alerts and summaries.
- `notification_deliveries` — per-channel outcome for a notification
  (`delivered`, `dispatched`, `quiet_hours`, `blocked_unverified`, `queued`,
  `sent`, `failed`). Channel statuses are what the UI uses to explain holds/blocks.

## API

All routes require auth and are mounted under `/api`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/notifications?filter=all\|unread\|read&page=&limit=` | Inbox page with deliveries and unread count |
| GET | `/notifications/unread-count` | Bell badge count |
| POST | `/notifications/:id/read` | Mark one read |
| POST | `/notifications/read-all` | Mark all read |
| POST | `/notifications/:id/snooze` | `{ minutes }` or `{ snoozedUntil }` |
| GET | `/notifications/preferences` | Preferences plus capability flags |
| PATCH | `/notifications/preferences` | Update switches, quiet hours, timezone, summaries |
| GET | `/reminders?status=active\|inactive\|all&taskId=` | Reminders list |
| POST | `/reminders` | Create reminder |
| GET | `/reminders/:id` | Read reminder |
| PATCH | `/reminders/:id` | Update reminder (including pause/resume) |
| DELETE | `/reminders/:id` | Delete reminder |

## Worker and configuration

The reminder scheduler runs inside the API process on startup and stops on shutdown
(`backend/src/services/reminderScheduler.js`). Each tick locks due reminders with
`FOR UPDATE SKIP LOCKED` (so multiple API instances don't double-fire), advances
repeating reminders in the user's timezone (handles DST and month-end clamping),
creates notifications, and then evaluates opt-in task alerts and summaries using the
existing `jobs` queue for email work. One process suffices for the demo stack.

Environment variables (all in `.env.example`):

- `EMAIL_NOTIFICATIONS_ENABLED` — default `false`; email reminders are recorded as
  `blocked_unverified` until this is `true` and a sender domain is verified.
- `REMINDER_WORKER_INTERVAL_MS` — default `60000`; fallback poll interval.

No new paid services or dependencies were added.

## Limitations / follow-ups

- Browser Web Notifications and service workers need a secure context (HTTPS or
  `localhost`). The current demo URL is plain HTTP, so a real visitor browser may
  refuse permission there; in-app + socket delivery works over HTTP. Enable HTTPS
  before relying on browser notifications.
- Push notifications (FCM/APNs) remain blocked/unconfigured; the Preferences screen
  shows push as unavailable and no push credentials are stored.
- Real email delivery remains gated until the Resend sender domain is verified.
- Automatic task alerts/summaries default off; task alerts are opt-in in
  Preferences, and reminders are only created explicitly by the user.

## Verification

- Backend integration suite `backend/tests/integration/notifications.test.js`
  covers preferences/validation, reminder CRUD + ownership, due-reminder firing and
  read state, repeating DST/until logic, snooze rescheduling, channel gating/quiet
  hours, task alert dedupe/to-leak guards, summaries, and the email job gate.
- Frontend suites `Notifications.test.jsx`, `NotificationContext.test.jsx`,
  `notificationsUtils.test.js` cover inbox actions, reminder create/edit/pause/delete,
  preferences save with browser opt-in, realtime context handling and timezone
  conversion.
- Live stack check: `p12-api-check.mjs` and `p12-live-audit.mjs` (scratch) exercised
  real API + worker firing, socket realtime updates, mobile 390×844 and desktop
  1440×900 layouts with zero horizontal overflow.
