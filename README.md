# Ajaia Docs

A lightweight collaborative document editor for a small team: write a doc, bring in existing notes, share it with the right level of access, and work on it together without losing anyone's changes.

**Live demo:** https://ajaia-docs-ivory-three.vercel.app (free hosting: Vercel + Neon Postgres; nothing to install or pay for)
**Walkthrough video (5 min):** https://www.loom.com/share/6e3b2c037fc94b3aaea8265f083b830f

| | |
|---|---|
| ![Dashboard](docs/screenshots/02-dashboard-owner.jpg) | ![Editor](docs/screenshots/03-editor.jpg) |
| ![Share dialog](docs/screenshots/04-share-dialog.jpg) | ![Comments as a viewer](docs/screenshots/09-comments-viewer.jpg) |
| ![Version history](docs/screenshots/10-version-history.jpg) | ![Outline, highlight, word count](docs/screenshots/11-outline-highlight-wordcount.jpg) |

More in [`docs/screenshots/`](docs/screenshots), including the light theme, live updates, the conflict banner and the read-only viewer.

## The product slice

One job, done end to end: **a team member drafts a document and gets feedback from colleagues on it.**

| Layer | What it covers | Why it's in scope |
|---|---|---|
| **Core** (the brief's requirements) | Create, rename, rich-text edit, autosave and reopen · import `.txt` / `.md` / `.docx` · share as editor or viewer · owned vs. shared views · Postgres persistence | The minimum for the job to work at all. Built, tested and deployed first. |
| **Collaboration layer** (stretch) | Conflict-safe saving · live updates · presence · comments (viewers too) · version history · export | What makes *shared* work trustworthy: you see who's there, nobody silently overwrites anyone, feedback attaches to the text, and mistakes can be undone. Each piece reuses the core's version counter and heartbeat instead of new infrastructure. |
| **Deliberately cut** | Real-time character-level co-editing (CRDT), suggestion mode, @mentions and notifications, real authentication, images, tables | Each needs new infrastructure (a socket server, an identity provider, file storage) or a much bigger editor surface. Reasons are in [ARCHITECTURE.md](ARCHITECTURE.md#deliberately-not-built). |

## Demo accounts

Authentication is mocked. On the sign-in page you pick an account; no password needed.

| Name       | Email             |
|------------|-------------------|
| Alice Chen | `alice@ajaia.dev` |
| Bob Okafor | `bob@ajaia.dev`   |
| Carol Diaz | `carol@ajaia.dev` |

A fresh database is seeded with one **Welcome** document owned by Alice and shared with Bob (**can edit**) and Carol (**view only**), so the sharing model is visible right away. To switch users, use the avatar menu → **Switch account**.

> The live demo uses one shared database, so you may see documents other reviewers created. Use two browser windows (one normal, one private) to be two users at once.

### 2-minute review path
1. Sign in as **Alice**. Create a document, rename it, and format it (headings, bold/italic/underline, lists). Watch "Saved" under the title.
2. Click **Share**, invite `bob@ajaia.dev` as **Can view**.
3. Switch to **Bob**. The doc appears under **Shared with me** with a *View only* badge, and the editor is read-only.
4. As Alice, change Bob to **Can edit**. Bob can now edit, but still can't share or delete.
5. Drop a file from [`samples/`](samples) onto **Import a file** to turn it into a new document.
6. **Collaboration:** open the Welcome doc as Bob in one window and as Alice in a private window. Each sees the other's avatar in the header (a pencil means they're typing). Edits appear in the other window within ~4 s. Edit in both at the same moment and the second save shows the conflict banner instead of overwriting.
7. **Comments:** as Carol (view only), select some text and click **Comment**. As Alice, reply, then resolve it with ✓.
8. **History & export:** open **Version history** (clock icon), preview an older version and **Restore** it. Then use **⋯ → Markdown / Web page / Print to PDF**.

## Features

- **Documents:** create, rename (inline title), edit, delete (owner only). Autosave with a debounce plus a status indicator (Saving… / Saved / error with Retry). Ctrl+S saves immediately, and the browser warns before you leave with unsaved changes.
- **Rich text (Tiptap):** H1–H3, bold, italic, underline, strikethrough, **highlighter**, links, bulleted and numbered lists, quotes, code blocks, dividers, alignment, undo/redo. Markdown shortcuts work too (`# `, `- `, `1. `, `**bold**`). Live word count, character count and reading time; a clickable **outline** of headings on wide screens.
- **File import:** `.txt`, `.md`/`.markdown` and `.docx`, **max 2 MB**, each becomes a new editable document. The title comes from the file's first heading, or the filename if it has none. Images inside `.docx` files are dropped. Other file types are rejected with a clear message.
- **Conflict-safe saving and live updates:** every save carries the version it was based on. If someone else saved first, the server returns **409** instead of overwriting them. The editor shows who changed it, with **Load their version** / **Keep mine**. Idle editors poll every 4 s and pull in other people's saves automatically, with a toast. Viewers see edits appear live.
- **Presence:** avatars of everyone else who has the document open, with a pencil badge when they're typing ("Bob is editing").
- **Comments:** select text → **Comment** (or Ctrl+Alt+M). Threaded replies, resolve / re-open, open vs. resolved filter, and highlighted anchors in the text (click one to jump to its thread). **Viewers can comment**, like Google Docs' "commenter". If the commented text is edited away, the thread shows as detached instead of attaching to the wrong words.
- **Version history:** edits are grouped into sessions per author (like Google Docs). Preview any version and **restore** it; a restore is itself a new entry, so it can be undone. Viewers can browse history; editors can restore.
- **Light and dark themes:** a sun/moon toggle in the header. It follows the OS setting until you choose, remembers the choice, and is applied before first paint (no flash). Colors are theme tokens, so components never hard-code white or black.
- **Export:** Markdown (`.md`), standalone web page (`.html`, which Word and Google Docs can open), and **Print / Save as PDF** with a clean black-on-white print layout.
- **Sharing:** the owner invites people by email as **editor** or **viewer**, can change roles and can revoke access. The dashboard separates **Owned by me** from **Shared with me** and shows who owns each shared doc.
- **Access control is enforced on the server** for every route. Documents you can't access return 404 rather than 403, so document ids don't leak.
- **Persistence:** Postgres. All HTML is sanitized against an allowlist before it's stored.

## Run locally

Requires Node 20+ (tested on Node 24).

```bash
npm install
npm run dev        # http://localhost:3000
```

That's it. With no `DATABASE_URL` set, the app uses **PGlite** (embedded Postgres in WASM), stored in `./.data/`. Tables and demo users are created automatically on first request. Delete `.data/` to reset.

To use a real Postgres instead:

```bash
cp .env.example .env.local   # then set DATABASE_URL
```

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Vitest suite (39 tests): access rules; documents, sharing, conflicts, version history, comments and presence against in-memory Postgres; comment anchoring; import; export |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |
| `npm run build && npm start` | Production build |
| `node scripts/make-sample-docx.mjs` | Regenerates `samples/project-update.docx` |
| `npm run reset-demo` | **Deletes all documents** in the database `DATABASE_URL` points to and restores the seeded Welcome doc (used to reset the shared demo) |

## Deploy (Vercel + Neon, both free tiers)

1. Push this repo to GitHub.
2. Create a free Postgres database at [neon.tech](https://neon.tech) and copy the **pooled** connection string (`...-pooler...neon.tech/...?sslmode=require`).
3. Import the repo in [Vercel](https://vercel.com/new). Framework: Next.js (auto-detected).
4. Add the environment variable `DATABASE_URL` = your Neon connection string, then deploy.

Tables, demo users and the Welcome doc are created automatically on the first request, so there's no migration step.

> Without `DATABASE_URL`, a serverless deploy would fall back to PGlite on an ephemeral filesystem, and data would not persist. Always set it in production.

## Project layout

```
src/
  app/                    Next.js App Router: pages + API route handlers
    api/                  REST endpoints (thin: parse → service → JSON)
    docs/[id]/            Editor page, toolbar, share dialog, comments + history panels, comment anchors
    dashboard.tsx         Document list, create, import dropzone
    login/                Mock sign-in
  server/                 Business logic (framework-agnostic, unit-tested)
    access.ts             Role → permission rules
    documents.ts          Document + sharing service (all access checks live here)
    import.ts             File → sanitized HTML conversion
    versions.ts           Version history: sessions, preview, restore
    comments.ts           Comment threads + permissions
    presence.ts           Heartbeat: who's here, version + comment change signals
    export.ts             Markdown / HTML export
    sanitize.ts           HTML allowlist
    validation.ts         Zod schemas
  db/                     Drizzle schema, connection, bootstrap + seed (demo-content.json)
tests/                    Vitest suites
samples/                  Example files for the import feature
scripts/                  Sample .docx generator, demo-data reset
docs/screenshots/         Screenshots of the main flows
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions and [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used.
