# Submission: Ajaia Docs

**Live product:** https://ajaia-docs-ivory-three.vercel.app
**Walkthrough video:** https://www.loom.com/share/6e3b2c037fc94b3aaea8265f083b830f
**Source:** this folder (also at https://github.com/henask12/ajaia-docs)

| Item | Location |
|---|---|
| Source code | `src/`, `tests/`, `scripts/` (+ config files at the root) |
| Setup and run instructions | [README.md](README.md) (`npm install && npm run dev`, no database setup needed) |
| Architecture note | [ARCHITECTURE.md](ARCHITECTURE.md) |
| AI workflow note | [AI_WORKFLOW.md](AI_WORKFLOW.md) |
| Live product URL | https://ajaia-docs-ivory-three.vercel.app |
| Walkthrough video URL | https://www.loom.com/share/6e3b2c037fc94b3aaea8265f083b830f (also in [VIDEO_URL.txt](VIDEO_URL.txt)) |
| Screenshots | [`docs/screenshots/`](docs/screenshots): sign-in, dashboards, editor, share dialog, viewer mode, live update, conflict banner, comments, version history, outline |
| Sample files for import | [`samples/`](samples): `.md`, `.txt`, `.docx` |
| Automated tests | [`tests/`](tests): 39 tests, run with `npm test` |

## Where to find evidence for each evaluation criterion

| You evaluate | Where to look |
|---|---|
| Turning an open prompt into a coherent product slice | README → *The product slice* (one job, core vs. collaboration layer vs. cuts) |
| Full stack: frontend, backend, persistence, access logic | `src/app` (UI + route handlers) → `src/server` (all business and access rules) → `src/db` (Postgres via Drizzle). Access matrix: `src/server/access.ts` |
| Quality of the editing experience | Live URL: autosave status, conflict banner, toolbar and shortcuts, outline, word count. Code: `src/app/docs/[id]/use-autosave.ts` |
| File upload and sharing | Dashboard import (`.txt/.md/.docx`, limits stated in the UI); Share dialog; `src/server/import.ts`, `src/server/documents.ts` |
| Infrastructure and deployment judgment | Vercel + Neon (free), zero-setup local DB, advisory-locked bootstrap, `npm run reset-demo`. ARCHITECTURE → *Deployment* |
| Code clarity and maintainability | Thin routes → service layer; editor split into focused hooks (ARCHITECTURE → *Editor code map*); 39 tests |
| Prioritization and tradeoffs under time pressure | ARCHITECTURE → *Build order* and *Deliberately not built*; this file → *Status* |
| Written and verbal communication | These docs + the walkthrough video |
| Mature use of AI tools | AI_WORKFLOW.md: what AI sped up, what I rejected or corrected, and how each claim was verified in a real browser |

## Test accounts

Mocked sign-in, no passwords. Pick an account on the sign-in page:

| Account | Email | Starts with |
|---|---|---|
| Alice Chen | `alice@ajaia.dev` | Owns the **Welcome** doc |
| Bob Okafor | `bob@ajaia.dev` | Welcome doc shared as **Can edit** |
| Carol Diaz | `carol@ajaia.dev` | Welcome doc shared as **View only** |

Tip: use a normal window and a private window to be two users at once (for example, to watch live updates or trigger a conflict).

## Status

**Working end to end (verified on the live deployment):**
- Create, rename, edit, delete; rich text (H1–H3, bold, italic, underline, strikethrough, lists, quotes, code, links, alignment)
- Autosave with status; reopen with formatting preserved
- Import `.txt`, `.md` and `.docx` (≤ 2 MB) as new documents; HTML sanitized; unsupported or empty files rejected with a clear message
- Share by email as editor or viewer, change role, revoke; *Owned by me* and *Shared with me* views
- Server-side access control (viewer edit → 403, no access → 404, signed out → 401)
- Conflict-safe saving (stale save → 409, with *Load their version* / *Keep mine*) and live pickup of others' saves
- Input validation and friendly error states; responsive down to phone width

**Optional stretch (all from the brief's list):**
- *Role-based permissions beyond basic access:* owner / editor / viewer, plus viewers can comment
- *Real-time collaboration indicators:* live presence avatars (viewing vs. typing) and live pickup of others' saves
- *Commenting:* text-anchored threads, replies, resolve / re-open, detached-anchor handling
- *Document version history:* sessions per author, preview, restore (and undo a restore)
- *Export:* Markdown, HTML, Print / Save as PDF
- Extras: highlighter, document outline, word count and reading time

**Intentionally not built:** character-level real-time co-editing (CRDT) and live cursors, suggestion mode, @mentions and notifications, real authentication, image upload.

**Next 2–4 hours:** real authentication with pending invites for unknown emails, Playwright end-to-end tests across two browser contexts, a diff view between history entries, and @mentions in comments. Details in [ARCHITECTURE.md](ARCHITECTURE.md).
