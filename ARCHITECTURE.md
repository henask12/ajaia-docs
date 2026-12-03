# Architecture note

## What I prioritized and why

The brief asks for depth over breadth, so I picked the four flows a reviewer will actually exercise and made each one solid end to end:

1. **Editing that feels trustworthy.** Rich text through Tiptap, autosave with a visible state machine (unsaved → saving → saved / error + retry), Ctrl+S, and an unsaved-changes guard. A doc editor that silently loses work is worse than one with fewer features.
2. **Sharing with real enforcement.** Owner / editor / viewer roles enforced in one server-side service, not just hidden in the UI. Owned and shared documents are visually distinct.
3. **Import that is product-relevant.** Upload `.txt` / `.md` / `.docx` → a new editable doc, sanitized, with clear limits.
4. **Zero-friction review.** Seeded accounts, a pre-shared welcome document, and a local setup that needs no database install.

With the core solid, I added the brief's optional stretch items in order of value per hour: role-based permissions, then live updates with conflict detection, presence, version history, comments, and export. Each one reuses machinery that was already there instead of adding new infrastructure (see "One heartbeat, many features" below).

## Build order (how the time went)

1. **Core first, end to end, deployed.** Data model and access rules, then editor and autosave, sharing, import, tests, docs, and the deploy to Vercel + Neon. I verified it on the live URL before touching anything optional.
2. **Depth on the core:** conflict-safe saving (version check → 409 → user chooses). It protects the most important property of an editor: never losing work.
3. **Stretch, in order of value per hour**, each built on something that already existed:
   - the 4-second poll became a *heartbeat* → presence
   - the version counter → version history and restore
   - the sanitized-HTML pipeline → export
   - the permission matrix gained one action (`comment`) → comments for viewers
4. **Hardening pass:** a browser test at phone width, the comment-anchoring regression, and splitting the editor component into hooks.

The brief suggests one small enhancement. I went further, but only after the core was complete and verified, and I stopped before anything needing new infrastructure. That line is explained under *Deliberately not built*.

## Stack

| Concern | Choice | Why |
|---|---|---|
| App | Next.js 16 (App Router) + TypeScript | Frontend and API in one deployable unit |
| Editor | Tiptap 3 (ProseMirror) | Gives a reliable rich-text model; building one from scratch isn't a good use of the timebox |
| DB | Postgres via Drizzle ORM | Same SQL dialect everywhere |
| Local DB | PGlite (embedded Postgres in WASM) | `npm install && npm run dev` just works. Also used by the tests |
| Prod DB | Neon Postgres (free) | Vercel's filesystem is ephemeral, so SQLite wouldn't persist |
| Validation | Zod | Same schemas for every API input |
| Styling | Tailwind CSS 4 | Fast to build a consistent dark UI |

## Request flow

```
Browser (client components)
   │  fetch JSON
   ▼
app/api/**/route.ts      ← parse + validate (Zod), resolve session user
   │
   ▼
server/*.ts              ← ALL access checks + business rules
   │                        documents · versions · comments · presence · export
   │                        every entry point calls requireAccess(user, doc, action)
   ▼
Drizzle → Postgres (Neon in prod, PGlite locally/tests)
```

Server-rendered pages (`/`, `/docs/[id]`) call the same service functions directly for their first render, so there's one code path for authorization.

### Editor code map (`src/app/docs/[id]/`)

The document page is split by responsibility, so each behaviour can be read and changed on its own:

| File | Responsibility |
|---|---|
| `doc-editor.tsx` | Wires the hooks together and lays out the page (header, banners, panels) |
| `use-autosave.ts` | Debounced saves, one request in flight, version check, conflict state, Ctrl+S, unsaved-changes guard |
| `use-collaboration.ts` | The 4-second heartbeat: presence plus pulling in other people's saves when it's safe |
| `use-comments.ts` | Thread loading and refresh, highlighting in the editor, detached detection, jump-to-text |
| `use-selection-quote.ts` | Turns a text selection into a comment anchor and positions the floating Comment button |
| `comment-anchors.ts` | Pure anchoring logic (quote + context → position) and the ProseMirror decoration plugin, unit-tested |
| `comments-panel.tsx`, `history-panel.tsx` | Side panels |
| `toolbar.tsx`, `doc-menu.tsx`, `editor-chrome.tsx`, `doc-insights.tsx`, `presence-avatars.tsx` | Presentational pieces |

## Key decisions and tradeoffs

- **Content is stored as sanitized HTML**, not ProseMirror JSON. HTML is what the import converters (`marked`, `mammoth`) produce. It round-trips through Tiptap losslessly for the supported nodes and is easy to export later. Every write goes through a single allowlist (`server/sanitize.ts`), so imported files or direct API calls can't inject scripts or event handlers.
- **Mocked auth.** The session cookie holds a seeded user id (httpOnly, SameSite=Lax). The brief allows this, and it keeps the focus on ownership and sharing. Swapping in real auth only touches `server/session.ts`.
- **404 instead of 403 for documents you can't see**, so ids don't reveal that a document exists. Viewers who try to edit get a 403 with a clear message.
- **Sharing by email against the user directory.** Sharing with an unknown email is an error, not a pending invite. Re-sharing updates the role (upsert), so there are no duplicate rows.
- **Optimistic concurrency instead of real-time co-editing.** Each document has a `version` counter. A save sends the version it was based on, and the server applies it with a single atomic `UPDATE ... WHERE id = ? AND version = ?`. If someone else saved first, zero rows match and the API returns **409** with the latest version and who changed it. The editor then pauses autosave, keeps the local edits, and offers **Load their version** or **Keep mine** (which rebases onto the latest version and saves). Idle editors poll every 4 s and apply remote saves without touching undo history or losing the cursor.
  - *Why not CRDTs (Yjs) or WebSockets?* Character-level merging needs a stateful socket server, which doesn't fit serverless hosting or a 4–6 hour budget. Version checks turn "silently lose work" into "be told and choose", for about 100 lines of code.
  - *Limit:* two people typing at the very same moment still get a conflict prompt rather than a merge.
- **One heartbeat, many features.** An open editor sends one small request every 4 s (`POST /presence`). It records that you're here (and whether you typed in the last 10 s), and returns who else is here, the document's current `version`, and a "comments stamp". The client fetches the full document only when `version` moved, and reloads comments only when the stamp changed. Presence, live updates and comment sync therefore cost one request per tab, with no WebSocket server. A tab closing sends a `keepalive` DELETE so others see you leave immediately.
- **Version history = coalesced snapshots.** Autosave fires about every second while typing, so storing every save would flood history. Each save writes a snapshot in the same transaction as the update, but consecutive saves by the same author merge into one *session* (new entry after a 5-minute pause or 30 minutes total), which is how Google Docs groups history. Milestones (*Created*, *Imported from x.md*, *Restored…*) always get their own entry. Restore is a normal versioned save plus a labelled entry, so it can itself be undone, and it goes through the same conflict check.
- **Comments anchor to text, not markup.** Putting comment marks inside the document HTML would mean commenting edits the content, so viewers couldn't comment and every comment would bump the version. Instead a comment stores the quoted text plus about 32 characters of context on each side (the approach annotation tools like Hypothesis use). The client re-finds it by scoring every occurrence on context similarity and renders highlights as ProseMirror *decorations* that are never saved. If the text is edited away, the thread is shown as **detached** rather than silently attaching to the wrong words. That case was a real bug found in browser testing and is now a regression test.
- **Permissions extend cleanly:** owner ⊃ editor ⊃ viewer, plus a `comment` action that viewers have (Google Docs' "commenter"). Resolving is allowed for the thread author or anyone who can edit; deleting for the author or the owner. Every rule lives in the service layer and is unit-tested.
- **Export runs on the server** (`GET /export?format=md|html`), so it goes through the same access check and returns a proper download. Markdown uses Turndown with rules for underline, strikethrough, highlight and tight lists. PDF is the browser's Print → Save as PDF with a dedicated print stylesheet: there's no headless-Chrome dependency, and the result is better typeset.
- **Schema bootstrap instead of migrations.** Idempotent `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` runs once per server process, inside a transaction holding a Postgres advisory lock so concurrent serverless cold starts can't race. That's fine at this scope; a real product would use `drizzle-kit` migrations.
- **Deployment:** Vercel (Node runtime) and Neon's pooled connection endpoint (PgBouncer), with prepared statements off and short idle timeouts. Everything runs on free tiers. Reviewers share one demo database; `npm run reset-demo` restores it to the seeded state.
- **Next.js Cache Components turned off.** Every page is per-user and dynamic, so static shells add complexity without benefit here.

## Testing

`npm test` runs 39 Vitest tests:
- `features.test.ts`: version-history sessions (including time-based splits with fake timers), restore and its permissions; comment threads, validation, resolve/delete permissions and re-open-on-reply; presence (others only, leave, version and comment stamps); Markdown/HTML export.
- `comment-anchors.test.ts`: re-finding a quote after edits above it, surviving small edits next to it, detaching (not jumping) when the text is replaced, and multi-block quotes.
- `documents.test.ts` › conflict detection: a stale save gets a 409 naming who changed the doc; a rebased save succeeds; a user without access gets 404, not a 409 that would leak the doc's existence.
- `access.test.ts`: the permission matrix for each role.
- `documents.test.ts`: the **real service layer against in-memory Postgres**. It covers create/rename/edit/reopen with formatting preserved, XSS stripping, the full share lifecycle (no access → viewer → editor → revoked), rejecting unknown users and sharing with yourself, and cascade on delete.
- `import.test.ts`: `.txt`, `.md` and a generated `.docx` convert correctly; bad type, empty, oversize and corrupt files are rejected.

I also verified each flow in a real browser, including on the live deployment: formatting persisting across reload, viewer read-only state plus a 403 from the API, 404 for an unshared user, import with script stripping, presence with simulated second and third users, commenting as a viewer, history preview and restore, live updates, exports, and phone-width layout.

## Deliberately not built

Character-level real-time co-editing (CRDT) and live cursors, suggestion mode (tracked changes), @mentions and notifications, real authentication, pending invites for unknown emails, image upload, tables, .docx export.

## Next 2–4 hours

1. **Real auth** (Auth.js email magic link) plus pending invites for emails without an account. This is the biggest gap before real use.
2. **Playwright end-to-end tests** across two browser contexts: share → comment → conflict.
3. **Version diff view**: highlight what changed between two history entries.
4. **@mentions in comments** with an in-app notification list.
5. If real-time co-editing became a requirement: Yjs plus a Hocuspocus server on a long-running host (Fly.io or Railway), keeping Postgres for persistence and permissions.
