# MemoSpace — Product Requirements Document (PRD)

**Version:** 1.0 — all 12 `grill-me` decisions recorded; ready for approval
**Date:** 2026-12-19 (UTC)
**Baseline:** `develop` @ `2bccc51` (PR #70 merged; PR #69 open, not merged)
**Companion documents:** `MEMOSPACE_FEATURE_GAP_ANALYSIS.md` (523-feature gap matrix), `MEMOSPACE_IMPLEMENTATION_ROADMAP.md`
**Source inventory:** `MemoSpace_Feature_Inventory.txt` (SHA-256 `8001f2ba7dc0f73ffd3bf1e79d93329f60ae56ca83fa26b4beba72df9470237a`)

> Status note: the `grill-me` interview is complete — all 12 decisions in §11 are recorded with the user's selected option. This PRD is ready for user approval and merge of PR #71; nothing in the gap matrix is claimed as implemented.

## 1. Product vision

MemoSpace is an all-in-one, private productivity workspace: advanced notes, tasks and projects, calendar/planning, knowledge management, document/audio capture, AI-assisted work, collaboration, automation and custom databases. It keeps the existing warm charcoal + orange MemoSpace identity and remains simple to use despite advanced depth. Valuable capabilities are available to free users wherever technically and financially sustainable; expensive external providers stay optional, cost-controlled and honest about configuration state.

## 2. Goals and success outcomes

- Close feasible gaps in the 523-item inventory without rebuilding any of the 62 existing complete features.
- Make every new function durable, authorized, validated, responsive (1920/1440/1024/768/390 px), animated with purpose, and covered by tests.
- Preserve existing notes/tasks data, API contracts, authentication and design system.
- Replace placeholder impressions with real persisted data and explicit blocked/configuration states.
- Deliver in reviewable, independently green PR slices, never merging without the user's explicit instruction.

### Non-goals / guardrails for the first release slices

- No destructive rewrite of the React/Express/MySQL architecture, no unrelated visual identity, no fake real-time collaboration via polling, no fake OAuth or fake AI providers.
- No end-to-end encryption claim unless full client key lifecycle/storage/recovery is implemented.
- No unlimited paid external services without quotas/provider abstraction; no paid account creation or secret leakage.
- Desktop application shell (15.21) is deferred until web/PWA stability (Decided Q11); external integrations remain blocked until credentials exist.

## 3. Users and primary jobs

1. **Individual knowledge worker/student:** capture notes, organize notebooks/tags, write long-form documents, extract tasks, plan days/weeks, study with AI/flashcards, search everything.
2. **Project-oriented user:** manage tasks/projects/boards, deadlines/milestones, calendar views, recurring work and dependencies.
3. **Second-brain user:** link notes, daily notes, backlinks, graph, templates, imports and related recommendations.
4. **Collaborator/team member:** share notes/folders/workspaces, comment/mention, edit together in real time under ACLs, assign tasks.
5. **Automation/power user:** API keys, webhooks, integrations, custom databases/views and productivity analytics.

## 4. Product principles and UX requirements

- **Identity:** preserve palette: `#111315`, `#171A1D`, `#1B1F22`, `#252A2E`, `#353C42`, text `#F3F0EA`/`#B8B1A8`/`#91999F`, orange `#E16A3A`/`#F07A4A`/`#38231B`, danger `#E17A78`, success `#75B798`, warning `#DDAE61`; Inter + Fraunces italic; shared tokens/spacing/iconography; extend existing `Modal` blur backdrop and shell widths. Introduce new colours only for accessible status distinctions or properly designed themes.
- **Motion:** meaningful transitions ~150–300 ms for navigation/sidebar/drawer, staggered card entry (subtle), hover elevation, modal/dropdown/toast, tabs/segmented controls, filter/sort/search result transitions, editor toolbar/focus/save status/collapsible blocks, skeleton shimmer and progress; GPU-friendly transforms/opacity; no excessive bounce/parallax; respect `prefers-reduced-motion`. Reuse existing CSS animations; new animation dependency must be justified.
- **Responsive:** all views tested at 1920, 1440, 1024, 768, 390 px; no document horizontal overflow; mobile drawers and touch targets ≥44 px.
- **Accessibility:** semantic labels/roles, keyboard paths, visible focus, contrast ≥4.5:1 for text, reduced-motion, screen-reader announcements/audits.
- **States:** every list/view has loading skeleton, empty, error/retry and success feedback; no placeholder buttons; unavailable external features show explicit configuration state.
- **Editor:** extend TipTap rich-text foundation; preserve sanitized HTML; any Markdown support should round-trip safely with existing HTML.

## 5. Functional requirements by domain

Priority codes refer to the 6-phase roadmap. Statuses in parentheses refer to the gap analysis. Each requirement inherits the full item-level acceptance criteria from its `MEMOSPACE_FEATURE_GAP_ANALYSIS.md` row(s).

### 5.1 Advanced Note Management (Phase 1; PDF/AI subfeatures later)

- **FR-NOTE-01 Editor core:** preserve existing rich-text features (1.01–1.08, 1.10–1.14, 1.22 etc.) and complete missing editor capabilities: H1/H2/H3 toolbar completeness, strikethrough/highlight/font colors, tables, video/audio/file attachments, bookmarks/internal links, code blocks with syntax highlighting, equations, block handles/drag reorder, collapsible/callout/quote blocks, Markdown mode/shortcuts, templates, distraction-free mode, reading time, crash-recovery of unsaved content, version history/restore, note lock, duplicate, print and export to PDF/Markdown/HTML/TXT/DOCX.
- **FR-NOTE-02 Autosave/history:** existing 2s debounced autosave stays; add persisted local crash-recovery drafts (Decided Q6) plus immutable version snapshots; restore creates a new revision; never lose user content.
- **FR-NOTE-03** Decided (Q3): general file uploads go through a `StorageProvider` abstraction with local disk/Docker volume as the default; existing image attachments/URLs stay compatible; PDF/DOCX/XLSX/audio/video allowlists, MIME/magic/size validation, previews/downloads; optional S3-compatible adapter later when credentials exist.
- **FR-NOTE-04 Export/print:** JSON export/import remains backward compatible; add note-level standard formats and print; full workspace export belongs to Phase 1 backup slice.

### 5.2 Organization and Workspace (Phase 1 core; advanced customization Phase 6)

- **FR-ORG-01** Preserve flat categories/folders, unlimited tags, multi-tag notes, archive/trash/restore, grid/list, recently updated.
- **FR-ORG-02** Add notebooks/subfolders (nested trees, max depth/cycle checks), notebook covers/icons, tag/note colors, pinned/favorite folders, recently viewed/edited, bulk note selection/management/move, sort by size/custom sort, breadcrumbs, quick-access shortcuts.
- **FR-ORG-03** Decided (Q2): add multiple workspaces (personal/professional) in the Phase 2 foundation — `workspaces` + membership, backfill all existing rows into a default personal workspace, personal/professional switcher, and scope all domain queries by workspace. UI sidebar arrangement/widgets/custom dashboard remain Phase 6; team/shared workspaces reuse this model in Phase 5.
- **FR-ORG-04** Unlimited counts: no artificial caps for notes/tasks/tags/folders/boards; cost-sensitive storage/AI governed by transparent quotas/abuse limits.

### 5.3 Advanced Search (Phase 1; OCR Phase 3; semantic Phase 4)

- **FR-SRCH-01** Preserve global title/content/tag/folder search, partial ngram matching, filters and sort.
- **FR-SRCH-02** Add updated-date filter, advanced filter composition, search operators/syntax, history, saved searches, suggestions/typeahead, match highlighting, fuzzy typo tolerance, note-type filter.
- **FR-SRCH-03** Add attachment/document text search and OCR search after Phase 3 upload/extraction; semantic/hybrid search in Phase 4 via embeddings with citations and ownership filters.
- **FR-SRCH-04** Universal search unifies notes, tasks, attachments/documents, clips with per-type result groups and scope filters; no cross-user leakage.

### 5.4 Task and To-Do Management (Phase 1 core; advanced Phase 2)

- **FR-TASK-01** Preserve existing task statuses (pending/in_progress/completed), dates, descriptions, checklists, Kanban/List, DnD, search/filter/sort, Today/upcoming/overdue, archive/trash/duplicate, bulk actions and required note link behavior.
- **FR-TASK-02** Decided (Q1): make tasks standalone-capable with an optional note link (`tasks.note_id` nullable via migration); new tasks may omit a note; existing task↔note links and create-from-note/auto-note flows keep working; permanent note deletion stays blocked while linked tasks exist.
- **FR-TASK-03** Add Urgent priority, selected-text→task, checklist-item→task, task-only categories/tags/labels, nested subtasks, progress/completion %, comments, attachments, activity history, task→note conversion, this-week filter, calendar view, recurring tasks, dependencies, reminders and automatic overdue detection.
- **FR-TASK-04** Reminder rules: reminder date/time + timezone, repeat rule, channels (in-app/browser/email/push as configured), snooze/history/preferences; no notification without explicit user preference.

### 5.5 Kanban and Project Management (Phase 2)

- **FR-PROJ-01** Unlimited projects; multiple boards; custom columns/statuses (default To Do/In Progress/Review/Completed plus existing task-status compatibility); drag-and-drop cards; card colors/labels/descriptions/checklists/subtasks/due dates/priority/comments/attachments.
- **FR-PROJ-02** Project deadlines/milestones/progress/dependencies/templates/board templates/duplicate/archive/activity/overview; search/filter across projects.
- **FR-PROJ-03** Views: List, Calendar, Timeline, Table, Gantt, plus project overview dashboard; reuse Tasks engine where domain semantics match; every view persists state.

### 5.6 Calendar and Scheduling (Phase 1 foundation, Phase 2 enhancements)

- **FR-CAL-01** Decided (Q8): build the MemoSpace-native calendar first — Phase 1 foundation (events CRUD, all-day, timezone, basic views, task/note links, agenda) and Phase 2 enhancements (week/month/year, drag scheduling, recurrence, reminders, upcoming dashboard). External calendar integrations stay blocked until real OAuth credentials exist.
- **FR-CAL-02** Decided (Q8): Google Calendar and Outlook Calendar sync are implemented behind an OAuth adapter but only enabled after real credentials are supplied and live-tested; tokens encrypted server-side; clear blocked/config state until then.

### 5.7 Reminders and Notifications (Phase 1; email blocked)

- **FR-NOTIF-01** Decided (Q9): Phase 1 ships in-app notification center (read/unread, history, snooze, preferences/quiet hours) plus browser Web Notifications opt-in via service worker; reminder scheduler/worker in Phase 1.
- **FR-NOTIF-02** Decided (Q9): browser notifications ship in Phase 1 via Web Notifications opt-in; push (FCM/APNs) stays optional/blocked until credentials exist; email reminder jobs/templates are built and queued behind a verified-domain flag, activating automatically once a sender domain is verified (currently blocked).
- **FR-NOTIF-03** Daily/weekly summaries respect preferences, timezone and user ownership; no leaking private note content in notification bodies.

### 5.8 AI-Powered Features (Phase 4)

- **FR-AI-01** Decided (Q5): extend `llmClient.js` into a provider-agnostic adapter supporting chat, embeddings and transcription; use the configured chat provider where enabled and local/open-source fallbacks where feasible (Tesseract OCR, optional local Whisper/embeddings); add cost ledger, quotas, caching, citations, streaming and prompt templates.
- **FR-AI-02** Decided (Q5): AI is explicitly opt-in; per-note/user authorization checked before retrieval; prompts/citations/sources shown; no automatic write to user title/tags/folder; cost ledger, quotas, caching; keys/secrets remain server-side; no paid service called unexpectedly; provider failures degrade clearly. Features cover writing assistant/editor commands, prompt-to-note, summarize/rewrite/grammar/tone/translate/expand/shorten, title/tag suggestions (existing behavior preserved), task extraction/meeting summaries, organized-document generation, Q&A/semantic search/related/duplicates, flashcards/quizzes/study guides/mind maps, transcription/PDF/document chat, daily planning/prioritization/project summaries/custom prompts.
- **FR-AI-03** Audio/transcription features comply with recording consent; transcripts are searchable and user-scoped.

### 5.9 Collaboration and Sharing (Phase 5)

- **FR-SHARE-01** Decided (Q7): Phase 5 implements full sharing scope — notes, folders/notebooks and workspaces; public and private links; password-protected and expiring links with hashed tokens; view/edit/admin roles; email invitations, revocation, activity audit and shared export. All permissions enforced server-side.
- **FR-SHARE-02** Decided (Q4): real-time collaborative editing uses **Yjs CRDT + WebSocket provider**, live cursors/presence, comments/replies/@mentions, assignment, activity history, collaborative version restore, email invitations; server persists document state; existing Socket.IO remains for notifications; never simulate real-time with polling.
- **FR-SHARE-03** Server-side ACL on every resource; share links use hashed tokens, rate limits, audit logs, and secure password verification.

### 5.10 Knowledge Management and Second Brain (Phase 2)

- **FR-KB-01** Internal links/backlinks/bidirectional references/note IDs, automatic link detection, related notes/recommendations, embedded note references.
- **FR-KB-02** Daily/weekly/monthly notes, wiki-style pages, knowledge categories, custom properties, database-style collections, library view, Zettelkasten workflows/types (literature/fleeting/atomic).
- **FR-KB-03** Interactive knowledge graph with filters; visual canvas/infinite brainstorming/mind maps; link notes to projects/tasks.

### 5.11 Audio, Voice and Recording (Phase 3; AI summaries Phase 4)

- **FR-AUDIO-01** In-note recording, audio uploads/playback with speed, attachments; transcript storage, timestamps, speakers, highlights, searchable transcripts, multi-language support, voice-to-text, recording-to-note; AI summaries/action items in Phase 4.

### 5.12 Document Scanning and File Management (Phase 3)

- **FR-FILE-01** Generic file uploads/previews/downloads/bulk download; PDF upload/viewer; annotations/highlights/comments/drawing; merge/split/rotate/rearrange; text extraction and OCR for PDFs/images; image annotations/crop; file versioning, file search, document categorization, drag-drop uploads.

### 5.13 Web Clipping and Content Capture (Phase 3)

- **FR-CLIP-01** Decided (Q12): separate `extension/` package inside the repo, Manifest V3 first, sharing a scoped capture API with MemoSpace; supports full page/simplified article/selection/screenshot/images/URLs/YouTube capture, auto title/description, bookmarks, organize/highlight/annotate/search clips; load-unpacked testing locally; publishing to Chrome Web Store/Firefox Add-ons blocked until store developer accounts exist.

### 5.14 Productivity and Personal Planning (Phase 2)

- **FR-PLAN-01** Personal dashboard/widgets; daily/weekly/monthly planners; morning/evening checklists; goals/progress; habits/streaks; journals (daily/mood/gratitude); expense notes; reading/watch/shopping/travel/meeting/study/exam lists/planners; Pomodoro/focus/time tracking; productivity stats/score/weekly report/completed stats/heatmap/streaks; private by default.

### 5.15 Customization and UX (Phase 1 core; advanced Phase 6)

- **FR-UX-01** Keep light/dark/system themes, keyboard shortcuts, quick note creation, responsive mobile/tablet, smooth animations; add command palette, global quick-add, full-screen/distraction-free editor, accessibility/screen-reader support.
- **FR-UX-02** Phase 6: custom accent colors/themes/fonts/font size/editor width/density, dashboard widgets, sidebar arrangement, custom keybindings, notification settings; desktop packaging deferred (Decided Q11).

### 5.16 Synchronization, Backup and Offline Access (Phase 1 export; Phase 3 imports; Phase 6 offline)

- **FR-SYNC-01** Decided (Q6): Phase 1 adds local crash-recovery drafts; Phase 6 adds full offline-first PWA (offline read/write queue, auto-resync, revision/change log, explicit conflict resolution/recovery copy — never silent overwrite). Preserve server persistence and Socket.IO cross-device sync.
- **FR-SYNC-02** Preserve manual/scheduled local MySQL backups + restore docs; add in-app manual backup/restore and cloud backups only with configured storage credentials; export/import entire workspace; import Notion/Evernote/Markdown/HTML/TXT/DOCX/PDF/Obsidian/OneNote.
- **FR-SYNC-03** Importers must preview/deduplicate/validate and preserve existing rows; failures reported per item.

### 5.17 Security and Privacy (Phase 1/6; social auth blocked)

- **FR-SEC-01** Preserve email/password auth, password reset, secure uploads, ownership scoping and rate limits; social auth/email verification remain on PR #69 until merged and configured with real credentials.
- **FR-SEC-02** Add 2FA, session/device management, logout all devices, login history, account deletion, privacy/retention controls, RBAC, private/password-protected notes, encrypted-at-rest storage where designed; end-to-end encryption only with full key lifecycle, never claimed until implemented.
- **FR-SEC-03** No secret in commits/PRs/logs/frontend; server-side validation/authorization on every new endpoint; audit security-sensitive actions.

### 5.18 Integrations and Automation (Phase 5; blocked providers)

- **FR-INT-01** OAuth connection framework with encrypted tokens/adapter pattern; provider integrations for Google Drive/Calendar/Gmail, Outlook/OneDrive, Dropbox, Slack, Discord, Teams, Zoom, GitHub, Zapier, Make.com, n8n as credentials become available.
- **FR-INT-02** Webhooks with signing/retries/delivery logs; scoped hashed API keys/public API; trigger/scheduled/if-then automation builder; email-to-note; share-to-MemoSpace.
- **FR-INT-03** No integration is advertised as working until credentials are configured and live-tested; use mock-provider tests for CI only.

### 5.19 Advanced Database Features (Phase 6)

- **FR-DB-01** Decided (Q10): generic custom-database engine using `databases`, `database_properties` and `database_rows` with validated JSON property values and typed property definitions (text, number, date, checkbox, select, multi-select, URL, email, status, relation, rollup, formula); sandboxed formula evaluator with no arbitrary code execution; filters/sort/group/templates, linked views, table/board/calendar/gallery, search, CSV import/export and database export; user/workspace scoped records.

### 5.20 Differentiators

- **FR-DIFF-01** Universal Inbox, Smart Daily Dashboard, AI Second Brain, Automatic Task Extraction, Connected Notes/Tasks/Projects/Calendar, Smart Knowledge Graph, Meeting Intelligence, Universal Search, Visual Workspace, One-Click Import — delivered as integrations over the domain features above, not duplicate subsystems.

## 6. Business rules and data relationships

- **Ownership:** every note/task/folder/tag/attachment/event/reminder/project/board/database belongs to a user and (where enabled) a workspace; service-layer authorization is mandatory even when UI hides controls.
- **Task↔Note (Decided Q1):** tasks become standalone-capable with an optional note link via migration (`tasks.note_id` nullable or equivalent); existing note-required flows stay, task creation from a note/editor still links, multiple tasks per note remain allowed, notes survive task deletion, and permanent note deletion stays blocked while linked tasks exist.
- **Priority:** existing none/low/medium/high plus new urgent; default none; sorting/filtering/badges consistent across Kanban/list/calendar.
- **Status:** existing three task statuses remain for backward compatibility; project boards may define custom columns/statuses mapped to task status semantics or a separate board status field.
- **Folders/tags:** flat folders/categories and flat tags remain; nesting adds `parent_id` with cycle/depth limits; deleting a folder/tag never deletes notes; tag/folder changes are user-scoped.
- **Deletion:** notes/tasks are soft-deleted to Trash first; permanent delete requires confirmation and cascade rules for comments/attachments/versions; linked task blocks permanent note deletion.
- **Sharing (Decided Q7):** owner can grant/revoke; public links are unguessable, hashed, expiring and optional password-protected; shared reads/writes resolve permission server-side; deletion/revocation takes effect immediately. Phase 5 includes notes, folders/notebooks, workspaces, public/private links, password/expiry, view/edit/admin roles, invitations, activity audit and shared export.
- **AI privacy:** AI requests require user opt-in and only retrieve notes the user owns/can access; no private content sent to third parties without consent; AI never silently rewrites user content.
- **Calendar/time:** store UTC instants + IANA timezone for events/reminders; task dates remain `YYYY-MM-DD` calendar dates; recurrence expansion respects DST and limits.
- **Offline conflicts:** server keeps revisions/change log; conflicts create a recoverable copy or show a merge/choose-copy UI; never silently overwrite.
- **Notifications:** preferences, quiet hours, timezone, read state; no duplicate or burst sends; email requires verified sender.
- **Imports/exports:** import validation, limits, dedupe summary; export includes a manifest/version; preserve existing data on failure.

## 7. Permissions and security model

- Roles: existing single owner; workspace roles `owner`/`admin`/`editor`/`viewer`; share link roles `view`/`edit`; admin-only operations (members, billing-like quotas, workspace deletion) require owner/admin.
- Auth: cookie JWT remains primary; new API keys are scoped/hashed with prefix lookup; secrets only server-side env; OAuth tokens encrypted at rest; 2FA secrets encrypted; rate limit auth, writes, share/public endpoints, AI and webhooks.
- Validation: Joi schemas server-side for all writes/queries; parameterized DB queries; sanitize HTML/Markdown; file type validation by magic bytes + allowlist + size; SSRF-safe fetch for clipping/integrations; path traversal protection.
- Privacy: user-scoped defaults; opt-in AI/sharing; account deletion cascade/anonymization; retention configurable; logs redact tokens/keys/content where sensitive.

## 8. Non-functional requirements

- **Performance:** paginate lists; batch hydration; avoid N+1; indexes for new foreign keys/filters/orders; debounce search/autosave; lazy-load heavy routes (calendar/graph/PDF/editor extensions); GPU-friendly animation; targets: existing fast notes/tasks flows stay responsive with large collections.
- **Reliability:** durable DB persistence, idempotent workers, retry/backoff, failure states, no lost data on autosave/import/sync.
- **Cost control:** free-friendly; local/free tools (Tesseract, local embeddings/Whisper where feasible); AI quotas/cost ledger; object storage optional; no unexpected paid API calls.
- **Compatibility:** modern desktop/mobile browsers; PWA/offline deferrable to Phase 6; responsive at mandated breakpoints; no breaking API changes for existing endpoints.
- **Maintainability:** typed/shape-validated modules, no giant components, shared hooks/utilities, tests alongside each slice.
- **Observability:** Pino event logs without secrets; audit/activity records; job/delivery health visibility.

## 9. Data and API architecture direction (to confirm during interview)

- Extend existing Express layers and Knex migrations; keep route prefixes backward compatible. New domains get own tables/services/routes.
- Migration sequence must reconcile open PR #69 (migration 12) before adding migration 14+; local dev DB currently has PR #69 columns/tables while code does not.
- Reuse `jobs` table/worker for AI/recurrence/reminders/imports/OCR initially; add dedicated queues if throughput demands.
- Attachments (Decided Q3): move from image-only `note_attachments` to a generalized file model while preserving existing image URLs/rows; use a `StorageProvider` abstraction with local Docker volume/disk default and optional S3-compatible adapter when credentials exist.
- Workspaces: backfill existing data into a personal workspace; maintain `user_id` ownership paths until all queries migrate safely.
- Collaboration (Decided Q4): use Yjs CRDT + WebSocket provider with server-side persistence/snapshots and ACL enforcement, live cursors/presence; existing Socket.IO continues for notifications; do not claim real-time editing with ordinary polling.
- AI (Decided Q5): provider-agnostic adapter supporting chat + embeddings + transcription; current configured chat provider plus local/open-source fallbacks where feasible (Tesseract OCR, optional local Whisper/embeddings); strict opt-in, cost ledger, server-only keys; embedding store choice remains a later implementation decision.
- Offline (Decided Q6): local persisted crash-recovery drafts in Phase 1; Phase 6 PWA/service worker + offline read/write queue + sync/conflict protocol with recovery copy; never silently overwrite unsaved content.

## 10. Delivery and acceptance

- Follow `MEMOSPACE_IMPLEMENTATION_ROADMAP.md`: one branch and one reviewable PR per slice, based on `origin/develop` (or explicitly stacked if approved), never merged by the agent.
- Every PR: backend lint/tests, frontend lint/tests/build, migration against test DB, live stack rebuild + Playwright flow at 390/1440px (plus 768/1024/1920 for layout changes), screenshot/vision check for UI, DB cleanup of throwaway users, evidence in PR body.
- Definition of Done for a feature: documented requirements; UI/persistence/API/auth verified; loading/empty/error states; mobile layout; acceptance tests pass; no critical regression.
- Existing 62 implemented features are regression-protected; no test disabled to make a build pass.

## 11. Decisions from the `grill-me` interview (all 12 answered)

All decisions were asked individually with a recommended default and answered by the user on 2026-12-19.

1. **Task↔note model (Q1) — DECIDED:** Standalone tasks with optional note link (user chose option 1). Existing task↔note links and create-from-note/auto-note flows are preserved; permanent note deletion remains blocked while linked tasks exist.
2. **Multiple workspaces (Q2) — DECIDED:** Introduce workspaces in the Phase 2 foundation (user chose option 1): create `workspaces` + membership, backfill existing notes/folders/tags/tasks into one default personal workspace, ship a personal/professional switcher, and scope new domain queries by `workspace_id`. Team/shared workspaces reuse this model in Phase 5.
3. **Storage for attachments/audio/PDF/backups (Q3) — DECIDED:** Use a `StorageProvider` abstraction with local Docker volume/disk as the default (user chose option 1). Existing image attachments and URLs remain compatible; an optional S3-compatible adapter can be added later when bucket credentials exist. Cloud backups stay blocked until credentials are configured.
4. **Collaboration engine (Q4) — DECIDED:** Use Yjs CRDT + a WebSocket provider (user chose option 1) with live cursors/presence and server-side persistence/snapshots, authorization via sharing ACL; existing Socket.IO remains for notifications. No custom OT engine and no polling-based “real-time” claims.
5. **AI provider strategy (Q5) — DECIDED:** Provider-agnostic adapter around `llmClient` (user chose option 1) supporting chat, embeddings and transcription; current configured provider for chat where enabled; local/open-source fallbacks where feasible (Tesseract OCR, optional local Whisper/embeddings); strict opt-in, cost ledger/quotas, caching, citations and server-only keys; no unexpected paid calls.
6. **Offline/conflict scope (Q6) — DECIDED:** Implement persisted local crash-recovery drafts in Phase 1 (user chose option 1), then full offline-first PWA in Phase 6: service worker/cache, offline read/write queue, automatic resync, revision change log and conflict resolution/recovery copy UI; never silently overwrite user content.
7. **Sharing/public links (Q7) — DECIDED:** Full sharing scope in Phase 5 (user chose option 1): notes/folders/notebooks/workspaces, public + private links, password-protected/expiring hashed tokens, view/edit/admin roles, email invitations, revocation, activity audit and shared export; server-side ACL on every operation.
8. **Calendar scope (Q8) — DECIDED:** Build the MemoSpace-native calendar first (Phase 1 foundation, Phase 2 enhancements) including events, views, recurrence, reminders, drag scheduling, note/task links and timezone/agenda support (user chose option 1). Google/Outlook Calendar OAuth sync is implemented behind an adapter but remains blocked until real credentials are configured and live-tested.
9. **Email/notifications (Q9) — DECIDED:** Phase 1 ships in-app notifications + opt-in browser Web Notifications with preferences/quiet hours/history/snooze (user chose option 1). Email reminder jobs/templates are built behind the verified-sender-domain flag and activate automatically once verified; push (FCM/APNs) remains optional/blocked until credentials exist.
10. **Advanced DB engine (Q10) — DECIDED:** Use a generic property engine (user chose option 1): `databases` + `database_properties` + `database_rows` with validated JSON values and typed definitions; relation/rollup support; sandboxed formula evaluator with no arbitrary code execution; table/board/calendar/gallery views, filters/sorts/groups, templates, CSV import/export. Dedicated tables per template are not used.
11. **Desktop app (Q11) — DECIDED:** Defer Electron/Tauri packaging until after the web/PWA phases (user chose option 1). PWA/offline web experience is delivered first; desktop packaging remains explicitly deferred with packaging/signing/release scope documented.
12. **Browser extension (Q12) — DECIDED:** Add a separate extension package inside the repo (`extension/`), Manifest V3 first (user chose option 1), sharing a scoped capture API with MemoSpace; build/test locally and load unpacked. Publishing to Chrome Web Store/Firefox Add-ons remains blocked until store developer accounts exist.

## 12. Decision log

| ID | Decision | Status | Date |
|---|---|---|---|
| Q1 | Standalone tasks with optional note link; preserve existing linked-task flows and note deletion guard while linked tasks exist | DECIDED — user selected option 1 | 2026-12-19 |
| Q2 | Workspaces in Phase 2 foundation: `workspaces` + membership, backfill existing data into default personal workspace, personal/professional switcher, workspace-scoped queries | DECIDED — user selected option 1 | 2026-12-19 |
| Q3 | `StorageProvider` abstraction with local Docker volume/disk default; existing image URLs preserved; optional S3 adapter later | DECIDED — user selected option 1 | 2026-12-19 |
| Q4 | Yjs CRDT + WebSocket provider for collaborative editing, live cursors/presence, server persistence, ACL enforcement; Socket.IO stays for notifications | DECIDED — user selected option 1 | 2026-12-19 |
| Q5 | Provider-agnostic AI adapter (chat/embeddings/transcription) with current configured provider plus local free fallbacks; strict opt-in, cost ledger, server-only keys | DECIDED — user selected option 1 | 2026-12-19 |
| Q6 | Local crash-recovery drafts in Phase 1; full offline-first PWA with sync queue, revision log and conflict recovery copy in Phase 6 | DECIDED — user selected option 1 | 2026-12-19 |
| Q7 | Full Phase 5 sharing: notes/folders/notebooks/workspaces, public+private links, password/expiry, view/edit/admin roles, invites, revocation, audit, export | DECIDED — user selected option 1 | 2026-12-19 |
| Q8 | Built-in MemoSpace calendar first (Phase 1 foundation + Phase 2 enhancements); Google/Outlook OAuth sync blocked until credentials exist and live-tested | DECIDED — user selected option 1 | 2026-12-19 |
| Q9 | In-app + browser notifications in Phase 1; email jobs/templates behind verified-domain flag activating automatically once verified; push optional/blocked until credentials | DECIDED — user selected option 1 | 2026-12-19 |
| Q10 | Generic custom-database property engine (databases/database_properties/database_rows + validated JSON), relations/rollups, sandboxed formulas, multi-view + CSV | DECIDED — user selected option 1 | 2026-12-19 |
| Q11 | Defer Electron/Tauri desktop packaging until after web/PWA phases; desktop remains documented as deferred | DECIDED — user selected option 1 | 2026-12-19 |
| Q12 | Separate `extension/` package in repo with Manifest V3 first, shared scoped capture API, load-unpacked testing; store publishing blocked until developer accounts exist | DECIDED — user selected option 1 | 2026-12-19 |
