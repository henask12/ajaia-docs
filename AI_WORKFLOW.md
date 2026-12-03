# AI workflow note

> Review and edit this note so it reflects your own experience. The facts below come from the actual build session.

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
- **Didn't take a false alarm at face value:** during browser testing, markdown shortcuts seemed broken. Inspecting the editor DOM showed the cause was synthetic input from the automation, not the app. Real key presses and toolbar actions behaved correctly.

## How I verified correctness and quality

- Conflict flow verified in the browser: a remote save appeared in an open editor with a toast; a concurrent edit produced the 409 banner; both "Load their version" and "Keep mine" were checked against what the server stored.
- `npm test` (19 tests: permission matrix, service layer against real Postgres semantics, import conversions and rejections), `tsc --noEmit`, ESLint, and `next build`, all passing.
- Manual end-to-end runs in a browser for each user: create → format → reload (HTML compared before and after), share as viewer → read-only UI plus API 403, upgrade to editor, unshared user → 404 page, import `.md` with an embedded `<script>` → stripped.
- Security review of the critical paths: authorization lives only in `server/documents.ts`, and every write is sanitized against an allowlist.
