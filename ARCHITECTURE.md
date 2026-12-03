# Architecture note

## What I prioritized and why

The brief asks for depth over breadth, so I picked the four flows a reviewer will actually exercise and made each one solid end to end:

1. **Editing that feels trustworthy.** Rich text through Tiptap, autosave with a visible state machine (unsaved → saving → saved / error + retry), Ctrl+S, and an unsaved-changes guard. A doc editor that silently loses work is worse than one with fewer features.
2. **Sharing with real enforcement.** Owner / editor / viewer roles enforced in one server-side service, not just hidden in the UI. Owned and shared documents are visually distinct.
3. **Import that is product-relevant.** Upload `.txt` / `.md` / `.docx` → a new editable doc, sanitized, with clear limits.
4. **Zero-friction review.** Seeded accounts, a pre-shared welcome document, and a local setup that needs no database install.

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
server/documents.ts      ← ALL access checks + business rules
   │                        (resolveAccess → can(access, action))
   ▼
Drizzle → Postgres (Neon in prod, PGlite locally/tests)
```

Server-rendered pages (`/`, `/docs/[id]`) call the same service functions directly for their first render, so there's one code path for authorization.

## Key decisions and tradeoffs

- **Content is stored as sanitized HTML**, not ProseMirror JSON. HTML is what the import converters (`marked`, `mammoth`) produce. It round-trips through Tiptap losslessly for the supported nodes and is easy to export later. Every write goes through a single allowlist (`server/sanitize.ts`), so imported files or direct API calls can't inject scripts or event handlers.
- **Mocked auth.** The session cookie holds a seeded user id (httpOnly, SameSite=Lax). The brief allows this, and it keeps the focus on ownership and sharing. Swapping in real auth only touches `server/session.ts`.
- **404 instead of 403 for documents you can't see**, so ids don't reveal that a document exists. Viewers who try to edit get a 403 with a clear message.
- **Sharing by email against the user directory.** Sharing with an unknown email is an error, not a pending invite. Re-sharing updates the role (upsert), so there are no duplicate rows.
- **Optimistic concurrency instead of real-time co-editing.** Each document has a `version` counter. A save sends the version it was based on, and the server applies it with a single atomic `UPDATE ... WHERE id = ? AND version = ?`. If someone else saved first, zero rows match and the API returns **409** with the latest version and who changed it. The editor then pauses autosave, keeps the local edits, and offers **Load their version** or **Keep mine** (which rebases onto the latest version and saves). Idle editors poll every 4 s and apply remote saves without touching undo history or losing the cursor.
  - *Why not CRDTs (Yjs) or WebSockets?* Character-level merging needs a stateful socket server, which doesn't fit serverless hosting or a 4–6 hour budget. Version checks turn "silently lose work" into "be told and choose", for about 100 lines of code.
  - *Limit:* two people typing at the very same moment still get a conflict prompt rather than a merge.
- **Schema bootstrap instead of migrations.** Idempotent `CREATE TABLE IF NOT EXISTS` runs once per server process. That's fine for one schema version; a real product would use `drizzle-kit` migrations.
- **Next.js Cache Components turned off.** Every page is per-user and dynamic, so static shells add complexity without benefit here.

## Testing

`npm test` runs 19 Vitest tests:
- `documents.test.ts` › conflict detection: a stale save gets a 409 naming who changed the doc; a rebased save succeeds; a user without access gets 404, not a 409 that would leak the doc's existence.
- `access.test.ts`: the permission matrix for each role.
- `documents.test.ts`: the **real service layer against in-memory Postgres**. It covers create/rename/edit/reopen with formatting preserved, XSS stripping, the full share lifecycle (no access → viewer → editor → revoked), rejecting unknown users and sharing with yourself, and cascade on delete.
- `import.test.ts`: `.txt`, `.md` and a generated `.docx` convert correctly; bad type, empty, oversize and corrupt files are rejected.

I also verified each flow manually in a browser: formatting persisting across reload, viewer read-only state in the UI plus a 403 from the API, 404 for an unshared user, and import with script stripping.

## Deliberately not built

Character-level real-time co-editing (CRDT) and presence cursors, comments and suggestions, version history, real authentication, pending invites for unknown emails, image upload, export, mobile-optimized toolbar.

## Next 2–4 hours

1. **Version history:** the `version` counter is already in place. Snapshot each version into a `document_versions` table and add a restore UI.
2. **Presence:** show who else has the doc open (a heartbeat row per viewer, piggybacking on the existing poll).
3. **Export** to Markdown/PDF (Turndown + print CSS).
4. **Real auth** (Auth.js email magic link) plus pending invites for emails without an account.
5. Playwright end-to-end test of the share flow across two browser contexts.
