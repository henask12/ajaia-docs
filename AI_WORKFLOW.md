# AI workflow note

## Tools used

- **Claude Code** (desktop app) as a pair programmer: planning, scaffolding, writing most of the first-draft code, running tests and builds, and driving a browser to check the app.
- The **Next.js 16 docs bundled in `node_modules/next/dist/docs`**, read before writing framework code, because this version changed APIs compared with older training data.

## Where AI materially sped things up

- **Scaffolding and boilerplate:** API route handlers, Zod schemas, Drizzle schema, and the share dialog and toolbar UI. Hours of typing became minutes of review.
- **Test authoring:** the in-memory-Postgres service tests and a test that builds a valid `.docx` in memory with JSZip, so the Word import is tested without a binary fixture.
- **Browser verification:** the agent ran the real app, clicked through every flow as all three users, called the API directly to probe permissions (viewer PATCH → 403, unshared user → 404, `.png` upload → 400), and read the console for errors.

## What I changed or rejected

- **Rejected SQLite + Prisma** (the first plan) once deployment was considered: Vercel's filesystem is ephemeral. Switched to Drizzle with PGlite locally and Neon in production, keeping zero-setup local runs *and* durable production data.
- **Turned off `cacheComponents`**, which the Next 16 scaffold enabled by default. After reading the bundled docs: it requires Suspense around every cookie read and keeps hidden routes alive with React Activity, which adds risk to a per-user editor for no benefit.
- **Rewrote the autosave logic** after ESLint (react-hooks) flagged a `useCallback` that called itself recursively. It's now a loop that drains queued edits with one request in flight, and failed patches are merged back so Retry doesn't lose edits.
- **Fixed a startup bug found only by running the app:** PGlite doesn't create its parent directory, so the first page load returned a 500. Unit tests (in-memory DB) couldn't catch it.
- **Improved import titles** after seeing an imported Markdown file titled `product brief`: a leading H1 now becomes the title.
- **Added a seeded, pre-shared welcome document** so reviewers see sharing working without setup. It's kept out of the test database so tests stay deterministic.
- **Picked optimistic concurrency over Yjs/WebSockets** for conflict handling. AI could have scaffolded a CRDT setup, but it needs a stateful socket server that free serverless hosting can't run. A version-checked atomic UPDATE plus polling delivers the user-facing outcome (no silent overwrites, live-ish updates) within the timebox.
- **Hardened the database bootstrap for serverless before the first deploy.** Several Vercel instances can cold-start at once and race on `CREATE TABLE`. Setup now runs in one transaction behind a Postgres advisory lock.
- **Fixed mobile layout bugs found by testing the live site at phone width.** The "Owner" badge was meant to hide on small screens, but two conflicting Tailwind display classes kept it visible. That squeezed the title to "Welco…" and wrapped the save status over three lines. The editor toolbar also took three rows. Fixed with a wrapper element, an icon-only Share button and a single swipeable toolbar row.
- **Caught a comment-anchoring bug by testing, not by trusting the design.** The first version re-found comments by quote plus occurrence number. In the browser, renaming "This document" made the comment jump to a different "a document" further down. I replaced it with context-scored matching (stored prefix and suffix, as annotation tools do) and added the exact scenario as a regression test.
- **Kept comments out of the document content.** The obvious AI-suggested approach is a Tiptap "comment mark" stored in the HTML. I rejected it because commenting would then be an edit: viewers couldn't comment, every comment would bump the version, and it could trigger conflicts. Decorations over text anchors keep comments separate.
- **Merged three polling loops into one heartbeat.** Presence, live updates and comment sync each wanted their own poll. One 4-second request now carries all three signals, and the full document is fetched only when its version changes.
- **Fixed what React's lint rules flagged** (`set-state-in-effect`) by deriving state during render and setting state only in async callbacks, instead of suppressing the rule.
- **A visual bug found by looking:** the mobile comments drawer was see-through because a custom `.glass` background overrode Tailwind's background color. Fixed with an explicit solid surface for drawers and menus.
- **Didn't take a false alarm at face value:** during browser testing, markdown shortcuts seemed broken. Inspecting the editor DOM showed the cause was synthetic input from the automation, not the app. Real key presses and toolbar actions behaved correctly.

## Judgment calls AI couldn't make for me

- **Scope.** AI made extra features cheap to produce, which is exactly when scope discipline matters. I held the line at "core complete, deployed and verified first", then added stretch items only where they reused existing pieces (the version counter, the heartbeat, the permission matrix). I stopped before anything needing new infrastructure: CRDT editing, real auth, file storage.
- **Maintainability over speed.** Once the editor component grew past ~700 lines, I had it split into focused hooks (`use-autosave`, `use-collaboration`, `use-comments`, `use-selection-quote`) and re-ran every flow in the browser afterwards. A refactor that isn't re-verified isn't finished.

## How I verified correctness and quality

- Conflict flow verified in the browser: a remote save appeared in an open editor with a toast; a concurrent edit produced the 409 banner; both "Load their version" and "Keep mine" were checked against what the server stored.
- `npm test` (39 tests, previously 19: permission matrix, service layer against real Postgres semantics, import conversions and rejections), `tsc --noEmit`, ESLint, and `next build`, all passing.
- Manual end-to-end runs in a browser for each user: create → format → reload (HTML compared before and after), share as viewer → read-only UI plus API 403, upgrade to editor, unshared user → 404 page, import `.md` with an embedded `<script>` → stripped.
- **Stretch features verified in the browser** against a fresh local database (so live demo data stayed untouched). I simulated a second and third user with real session cookies from a script to check presence avatars and live updates, commented as a viewer, replied, resolved, previewed and restored history, checked export downloads, and checked the desktop, wide and phone layouts.
- **Live deployment tested end to end** (not just localhost): UI flows as all three users, plus direct API probes. Viewer edit, share and delete → 403; no access → 404; signed out → 401; stale save → 409; bad id, empty title and non-JSON body → 400; `.md`/`.txt`/`.docx` import → 201; `.png` and empty files → 400. Test data was removed afterwards.
- **UX quality:** checked at desktop and phone (375 px) widths for overflow and layout, and confirmed empty, error, loading and read-only states each render something deliberate.
- Security review of the critical paths: authorization lives only in `server/documents.ts`, and every write is sanitized against an allowlist.
