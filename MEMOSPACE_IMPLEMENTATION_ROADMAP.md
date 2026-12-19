# MemoSpace — Phased Implementation Roadmap

**Version:** 0.1 (planning baseline; implementation starts after `grill-me` decisions)
**Date:** 2026-12-19 (UTC)
**Baseline:** `develop` @ `2bccc51`; planning branch `feat/memospace-expansion-plan`
**References:** `MEMOSPACE_FEATURE_GAP_ANALYSIS.md` (523 rows), `MEMOSPACE_PRODUCT_REQUIREMENTS.md`

## 0. How this roadmap works

- **Phases are dependency-ordered.** Each phase ends only when its exit criteria and matrix re-audit pass, or an explicitly documented external blocker remains.
- **One reviewable PR per slice.** Each slice is implemented on a `feat/<slice>` branch cut from `origin/develop`, verified (lint, unit/integration tests, build, migrations, live Playwright at required breakpoints), then reported with evidence as an open PR. The agent never merges.
- **No duplicate rebuilds.** Existing 62 implemented features stay; partial features extend existing components/endpoints/tables. Migrations are additive and preserve bars.
- **Mandatory self-prompt loop per slice:** (1) generate detailed implementation prompt (objective, requirements, reuse, architecture, dependencies, DB, security, UX, acceptance, tests); (2) implement against real code; (3) inspect own work; (4) write gap report against acceptance criteria; (5) generate a more specific correction prompt; (6) repeat until acceptance passes; (7) re-audit the full matrix after each major phase. Stop when verifiable criteria pass or an external blocker prevents progress; never loop on an unfixable blocker — record it.
- **Execution order inside a phase:** migrations + server services/API + authorization/tests → frontend states/interactions → motion/responsive/accessibility → live E2E + DB cleanup → PR + CI green.

## 1. Dependency map (high level)

```
Existing notes/tasks/auth/design system
        │
Phase 1 Core Productivity Foundation
  task model + reminders + calendar events + editor/note reliability
  + files/attachments foundation + organization/search + UX/command palette
  + Universal Inbox/Smart Daily Dashboard foundation
        │
Phase 2 Project & Knowledge Management
  workspaces/projects/boards/custom columns/views + advanced tasks
  + backlinks/daily notes/graph/canvas + calendar enhancements
  + productivity/planning + templates
        │
Phase 3 Documents, Audio & Capture
  generalized files/PDF/OCR + audio/transcription + browser extension
  + import/export ecosystem (Notion/Evernote/Obsidian/OneNote/MD/HTML/TXT/DOCX/PDF)
        │
Phase 4 AI Intelligence
  provider adapter/embeddings/retrieval + writing assistant + extraction
  + semantic search + document/audio AI + study tools + planning/prioritization
        │
Phase 5 Collaboration & Ecosystem
  sharing/ACL/comments/invites + real-time CRDT editing + team workspaces
  + OAuth integrations (when credentials) + public API/keys/webhooks/automation
        │
Phase 6 Advanced Platform
  advanced database engine/views/CSV + offline/PWA/sync/conflict
  + cloud backup/restore/full workspace export + advanced security
  + customization/desktop decision + web publishing/custom domains (if infra)
```

## 2. Phase 1 — Core Productivity Foundation

**Objective:** close the everyday gaps that make MemoSpace a credible complete workspace without waiting for external providers.

### Slices (each one PR unless noted)

1. **P1.1 Task model evolution (Decided Q1: standalone tasks with optional note link)** — standalone tasks with optional note link; Urgent priority; selected note-text→task and checklist-item→task; task-only categories/tags/labels; completion percentage; task→note conversion; preserve existing linked flows, note deletion guard and all current task tests.
   - DB: alter `tasks.note_id` nullable or equivalent, migrate/verify, update guards; tests for standalone + linked.
   - Exit: existing 209 backend / 173 frontend tests stay green + new tests; live task flow; DB cleanup.
2. **P1.2 Reminders & notification foundation (Decided Q9: in-app/browser first)** — reminders table + worker, in-app notification center, read/unread/history/snooze, notification preferences/quiet hours, browser notification opt-in (Web Notifications), overdue/upcoming scheduling; email channel wired behind verified-domain blocker and activates automatically once verified; push optional/blocked until credentials.
   - Depends on P1.1/tasks; `jobQueue`, `mailer` reuse.
3. **P1.3 Calendar foundation (Decided Q8: built-in first)** — MemoSpace-native events table/service/CRUD, all-day events, timezone storage, basic day/month agenda views, task/note links, upcoming-events widget; recurring/drag/week/year enhancements in Phase 2. Google/Outlook OAuth adapters stay blocked until real credentials exist and are live-tested.
4. **P1.4 Editor reliability & advanced blocks (split PRs if large)** — persisted local crash-recovery drafts (Decided Q6), Markdown mode/shortcuts, complete headings/strikethrough/highlight/font colors, tables, code blocks + syntax highlighting, equations, block handles/reorder, collapsible/callout/quote blocks; TipTap extensions and sanitizer; tests for HTML/Markdown round-trip.
5. **P1.5 Note history/templates/lock/export** — `note_versions` + restore, templates, note lock/password gate (not E2E claim), duplicate, print, export PDF/Markdown/HTML/TXT/DOCX; keep JSON export/import.
6. **P1.6 Attachments foundation** — Decided Q3: `StorageProvider` abstraction with local Docker volume/disk default (existing image flow/URLs preserved; optional S3 adapter later); generalized file attachments (PDF/DOCX/XLSX/audio/video/other allowlisted), drag-drop/upload/download/preview metadata, ownership validation; viewers/annotations/OCR in Phase 3.
7. **P1.7 Organization & bulk notes** — nested folders/notebooks tree, custom icons/covers/colors, tag colors, pinned/favorite folders, recently viewed, note multi-select + bulk manage/move, sort by size/custom sort, breadcrumbs, quick-access links; preserve flat folders migration.
8. **P1.8 Search improvements** — updated-date filter, advanced filter composition, search operators, history, saved searches, suggestions, highlight, fuzzy typo tolerance, note-type field if added; keep ngram index behavior and tests.
9. **P1.9 UX polish** — command palette, global quick-add, full-screen/distraction-free editor, accessibility/screen-reader pass, meaningful motion pass across nav/cards/Kanban/dialogs/toasts/skeletons with reduced-motion; preserve charcoal/orange identity.
10. **P1.10 Universal Inbox + Smart Daily Dashboard foundation** — capture notes/tasks/links/ideas/files into one inbox before organizing; daily dashboard shows today's/overdue tasks, upcoming events (if calendar slice), recently edited notes, daily goals; connected to existing TasksOverview/Dashboard without cluttering.

**Exit criteria:** all Phase 1 slices green; acceptance criteria for Phase 1 IDs in gap matrix pass; existing notes/tasks/auth regression suites + live flows pass at 1920/1440/1024/768/390; no placeholder controls; migration/rollback verified on clean test DB; external blockers documented.

## 3. Phase 2 — Project and Knowledge Management

**Objective:** add project execution, connected knowledge and planning tools on top of the Phase 1 model.

1. **P2.1 Workspaces foundation (Decided Q2: option 1)** — workspaces table/membership, default personal workspace backfill for existing rows, personal/professional switcher, scoped queries; preserve existing data/URLs. Team/shared workspaces reuse this model in Phase 5.
2. **P2.2 Projects, boards & custom columns** — projects CRUD/deadlines/milestones/progress/dependencies/templates/duplicate/archive/activity/search; multiple Kanban boards, custom columns/statuses with To Do/In Progress/Review/Completed defaults; card colors/labels/comments/attachments/subtasks; drag-and-drop; reuse TaskCard primitives.
3. **P2.3 Project views & overviews** — List, Calendar, Timeline, Table, Gantt views (persisted view state); project overview dashboard; search/filtering; activity timeline; relationship-safe with tasks.
4. **P2.4 Advanced task workflows** — recurring tasks (RRULE/next occurrence job), nested subtasks, dependencies/blocking, comments, attachments, activity history, this-week view, calendar-based task management.
5. **P2.5 Templates** — note/board/project/template management and creation flows (reuse templates from P1.5 where possible; no duplicate entity).
6. **P2.6 Knowledge foundation** — note links/backlinks/bidirectional references, automatic link detection, related note recommendations, embedded notes, daily/weekly/monthly notes, wiki-style pages, custom properties/collections, Zettelkasten types, knowledge categories; stable IDs.
7. **P2.7 Knowledge graph & canvas** — interactive graph with filters; visual/infinite canvas; mind-map creation; link notes to projects/tasks.
8. **P2.8 Calendar enhancements** — weekly/yearly views, drag-and-drop scheduling, recurring events, event reminders, daily agenda/planning, upcoming dashboard; integrate with task/calendar views.
9. **P2.9 Productivity & personal planning** — planner pages (daily/weekly/monthly, morning/evening checklists), goals/progress, habits/streaks, journals (daily/mood/gratitude), domain lists/planners (expense/reading/watchlist/shopping/travel/meeting/study/exam), Pomodoro/focus/time tracking, productivity stats/score/weekly report/heatmap; privacy isolation.
10. **P2.10 Search/database view bridge** — saved search refinements, universal search expansion; DB collection view shell (full engine Phase 6).

**Exit criteria:** project/board/task E2E flows, UI at all breakpoints, permission/isolation tests, migrations preserving prior rows, existing task/notes flows unregressed; phase re-audit updates matrix.

## 4. Phase 3 — Documents, Audio and Capture

1. **P3.1 PDF & file management** — PDF upload/viewer, annotations/highlights/comments/drawing, merge/split/rotate/rearrange, text extraction, OCR for scanned PDFs/images, image annotate/crop, general previews, file versions, file search, document categorization, bulk download; secure upload/scanning.
2. **P3.2 Audio & transcription** — in-note recording, audio upload/playback/speed, voice-to-text, transcript storage/timestamps/speakers, searchable transcripts, highlights, multi-language, lecture/meeting recording; provider abstraction (local Whisper or configured API); AI summaries/action items handoff to Phase 4.
3. **P3.3 Web clipping & browser extension (Decided Q12: separate `extension/` package, MV3 first)** — separate extension package (Manifest V3 first) sharing scoped capture API: full page/simplified article/selection/screenshot/images/URL/YouTube capture, metadata extraction, bookmarks, highlights/annotations, saved-content search, scoped API tokens; load-unpacked testing; store publishing blocked until developer accounts exist.
4. **P3.4 Import/export ecosystem** — full workspace export/import (notes/tasks/folders/tags/attachments/settings) with manifest/summary; importers for Notion, Evernote, Markdown, HTML, TXT, DOCX, PDF, Obsidian, OneNote; validation/dedupe/preview; preserve existing MemoSpace JSON contract.
5. **P3.5 Document/OCR search integration** — index extracted text/transcripts, search filters by type, highlight matches; unify with notes/task search; OCR queue/cost controls.
6. **P3.6 Capture-to-Inbox wiring** — clips/audio/PDF land in Universal Inbox/organize flows; link to notes/projects/tasks.

**Exit criteria:** real PDF/OCR/transcription/capture flows end-to-end with non-placeholder data; upload security tests; blocked only if provider/storage unavailable; memory/size limits tested; full test gates and Playwright at breakpoints.

## 5. Phase 4 — AI Intelligence

1. **P4.1 AI platform (Decided Q5: adapter + free/local fallbacks)** — extend `llmClient` into provider-agnostic chat/embeddings/transcription adapter; streaming, prompt templates, usage/cost ledger, quotas, user opt-in, caching, server-only keys; local/open-source fallbacks where feasible (Tesseract OCR, optional local Whisper/embeddings); semantic index/embeddings migration.
2. **P4.2 Writing & editor assistant** — editor AI commands/selection toolbar, prompt-to-note, summarize, rewrite, grammar/spelling, sentence structure, tone, translate, expand/shorten; diff/preview/apply; never auto-overwrite.
3. **P4.3 Knowledge retrieval** — ask questions about own notes with citations, semantic/hybrid search, related-note recommendations, duplicate detection, organization suggestions (existing title/tag/folder suggestions preserved).
4. **P4.4 Extraction & meetings** — task/action-item extraction from notes/transcripts, meeting summaries, rough-notes organizer, audio summaries; integrated with inbox/tasks/projects.
5. **P4.5 Study & planning AI** — flashcards/quizzes/study guides/mind-map generation with saved study items; daily planning, task prioritization, project summaries.
6. **P4.6 Document chat** — chat with PDFs/uploaded documents with page citations; requires P3 extraction; authorization checks per attachment/note.
7. **P4.7 AI privacy/cost audit** — prompt-injection/ownership tests, PII redaction, rate/cost tests, kill-switch behavior (`AI_ENABLED=false`/user off), no frontend key exposure.

**Exit criteria:** AI features opt-in, authorized, cost-capped, cited; failures/disabled states clear; no paid call without config; tests with mocked provider + at least one live smoke using configured provider if permitted (no secrets in logs).

## 6. Phase 5 — Collaboration and Ecosystem

1. **P5.1 Sharing & permissions (Decided Q7: full scope)** — share notes/folders/notebooks/workspaces; public/private links; password-protected/expiring/hashed tokens; view/edit/admin roles; ACL enforcement; invites/revocation/audit/shared export.
2. **P5.2 Real-time collaboration (Decided Q4: Yjs)** — Yjs CRDT + WebSocket provider, multi-user editing sessions, live cursors/presence, server-side persistence/snapshots; comments/replies/@mentions, task assignment, collaborative versions/restore, collaborative brainstorming; existing Socket.IO stays for notifications; do not fake with polling.
3. **P5.3 Shared workspaces** — team workspaces/notebooks/boards, member roles, activity history; reuse Phase 2 workspace model.
4. **P5.4 Integration framework & providers (blocked until credentials)** — OAuth connection/token-vault service, adapters for Google Drive/Calendar/Gmail, Outlook/OneDrive, Dropbox, Slack, Discord, Teams, Zoom, GitHub, Zapier/Make/n8n; mock CI + live smoke only when configured.
5. **P5.5 Public API, API keys, webhooks** — versioned public API docs, hashed scoped keys/rotation/revocation, signed webhook subscriptions/retries/delivery logs.
6. **P5.6 Automation** — trigger/scheduled/if-then rules, custom builder, automatic task/reminder/categorization workflows, email-to-note, share-to-MemoSpace.
7. **P5.7 Social auth/email verification (pending PR #69)** — merge after user approval + Supabase/provider credentials; email verification after verified sender domain; never claim until live tested.

**Exit criteria:** ACL/security tests (cross-user denial, revoked/expired links, CSRF/rate limits), collaborative E2E with multiple sessions, realtime proof (not polling), integration adapters tested with mocks and live only when configured; blocked providers clearly reported.

## 7. Phase 6 — Advanced Platform Capabilities

1. **P6.1 Advanced databases engine (Decided Q10: generic property engine)** — custom databases/properties via `databases` + `database_properties` + `database_rows` with validated JSON values (text, number, date, checkbox, select, multi-select, URL, email, status, relation, rollup, formula), filters/sort/group/templates/linked views, table/board/calendar/gallery views, search, CSV import/export, database export; sandboxed formula evaluator with no arbitrary code execution.
2. **P6.2 Offline/PWA & sync (Decided Q6: option 1)** — service worker/local cache, offline note/task access/editing queue, auto-resync, revision change log, explicit conflict resolution/recovery copy; never overwrite unsaved content.
3. **P6.3 Backup/recovery & workspace export** — in-app manual backup/restore, scheduled backup controls, full workspace export/import manifest; cloud backups only with configured storage (blocked otherwise).
4. **P6.4 Advanced security** — 2FA (TOTP/WebAuthn if scoped), session/device management, logout all devices, login history, account deletion, private/password-protected notes (complete), encryption at rest/key management, RBAC, privacy/retention controls; E2E only if full key lifecycle designed; no false claims.
5. **P6.5 Advanced customization (Decided Q11: desktop deferred)** — accent colors/multiple themes/custom fonts/font size/editor width/density, dashboard widgets, sidebar arrangement, custom keybindings, notification settings; desktop app deferred until after web/PWA phases; web publishing/custom domains only if infra exists (custom domains blocked on DNS/TLS).
6. **P6.6 Final audit/report** — re-audit all 523 rows, update `MEMOSPACE_FEATURE_GAP_ANALYSIS.md` statuses evidence, update PRD decision log, write `MEMOSPACE_IMPLEMENTATION_REPORT.md` with implemented/excluded/partial/blocked, DB/API changes, files, test/build/lint results, limitations.

**Exit criteria:** every unblocked feature has end-to-end evidence; remaining missing/blocked are documented with exact requirements; full regression suite + responsive/a11y/security checks pass; final report produced.

## 8. External blockers and how they clear

| Blocker | Blocks | Required to unblock |
|---|---|---|
| PR #69 unmerged + no Supabase project/provider creds | Google/Facebook/Apple auth, email verification | User merges/reviews PR #69; supplies Supabase URL/anon key (server env) + Google/Meta/Apple credentials; configured domain/redirect URIs; live test. Never commit secrets. |
| Unverified Resend/sender domain | Email reminders/notification emails/invites/2FA recovery email | Verify domain in Resend/SMTP, set MAIL_FROM; or keep in-app/browser channels only. |
| No provider OAuth apps | Google Drive/Calendar/Gmail/Outlook/OneDrive/Dropbox/Slack/Discord/Teams/Zoom/GitHub/Zapier/Make/n8n | Provider developer apps + client ID/secret/scopes/redirect URIs; integration framework built first; blocked features marked honestly. |
| No cloud storage bucket | Cloud backups, optional object storage | S3-compatible credentials/bucket; storage adapter already designed. |
| No DNS/TLS automation for customer domains | Custom domains for published pages | Domain/DNS integration + certificate provisioning or documented deferred manual setup. |
| SQLite/local DB drift from PR #69 | New migrations/tests | Reconcile `knex_migrations` + schema / use clean per-branch test DB before starting Phase 1 migrations. |

## 9. Risks and mitigations

- **Scope explosion:** 372 missing features; split into PR slices, no big-bang; phase exit gates; matrix statuses updated after each slice.
- **Existing regressions:** run full backend/frontend suites + live Playwright notes/tasks flows before/after each slice; keep endpoints backward compatible; no delete of user data.
- **Migration/drift conflicts:** clean test DB, migration numbering reconciliation, additive/backfill migrations, rollback checks.
- **Realtime collaboration complexity:** defer to Phase 5; dedicated CRDT engine; never claim polling as real-time.
- **AI cost/privacy:** provider adapter, opt-in, quotas/cost ledger, local OCR/embeddings/Whisper where feasible, server-only keys, prompt-injection and authorization tests.
- **Storage/processing limits:** file type/size limits, async OCR/transcription workers, range streaming, quotas, cleanup jobs.
- **UI fragmentation:** shared tokens/components/motion specs; one design system review per UI PR; responsive/a11y audits at mandated widths.
- **Blocked external features mistaken as done:** blocked register + explicit UI states; no fake integration.

## 10. Testing and quality gate per slice

- Backend: `npm --prefix backend run lint` + `npm --prefix backend test` (fresh counts); integration/API tests for every new endpoint; ownership/negative tests; migration test on clean `notes_app_test`.
- Frontend: `npm --prefix frontend run lint`, `npm --prefix frontend test -- --runInBand`, `npm --prefix frontend run build`; RTL tests for new components; no test disabled.
- Live: rebuild containers, run migrate, `/health` + web 200 + served bundle token check; Playwright flow against public URL; screenshots at 1920/1440/1024/768/390 for UI changes; `vision_analyze` evidence; delete throwaway users/rows and restore baseline counts.
- Security: authorization/cross-user denial tests, upload validation, rate-limit tests, secret grep of diff/PR; no secrets in logs/screenshots.
- Accessibility: keyboard path, focus, labels/roles, contrast, reduced-motion check on new UI.
- Self-audit: compare implemented slice against gap rows; write gap report; reprompt until pass; then phase re-audit matrix.

## 11. Delivery protocol / branch rules

- Re-check `git fetch origin && git log origin/develop -3`; cut `feat/<slice>` from `origin/develop` (or an approved stacked base); never edit `main`/`develop` directly.
- Write PR body to a file; final report lists UI changes, features, files, backend/DB changes, tests (fresh counts), build/lint, limitations, PR URL + **(not merged)**.
- Wait for CI checks via `gh pr view <n> --json statusCheckRollup`; all COMPLETED + SUCCESS/SKIPPED.
- User merges explicitly; then pull latest, delete merged branch, rebuild, verify health/web/bundle/DB counts; never merge on the user's behalf.

## 12. Immediate next step

Ask the `grill-me` questions one at a time (starting with Q1 task↔note model in the PRD), update `MEMOSPACE_PRODUCT_REQUIREMENTS.md` decision log, then start Phase 1.1 on a fresh branch from updated `origin/develop` after the user confirms the finalized requirements. No implementation begins before that confirmation.
