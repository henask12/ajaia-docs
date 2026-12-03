# Ajaia Docs

A lightweight collaborative document editor: create, format, import and share documents, with ownership and role-based access (owner / editor / viewer).

**Live demo:** _add your Vercel URL here_

## Demo accounts

Authentication is mocked. On the sign-in page you pick an account; no password needed.

| Name       | Email             |
|------------|-------------------|
| Alice Chen | `alice@ajaia.dev` |
| Bob Okafor | `bob@ajaia.dev`   |
| Carol Diaz | `carol@ajaia.dev` |

A fresh database is seeded with one **Welcome** document owned by Alice and shared with Bob (**can edit**) and Carol (**view only**), so the sharing model is visible right away. To switch users, use the avatar menu → **Switch account**.

### 2-minute review path
1. Sign in as **Alice**. Create a document, rename it, and format it (headings, bold/italic/underline, lists). Watch "Saved" under the title.
2. Click **Share**, invite `bob@ajaia.dev` as **Can view**.
3. Switch to **Bob**. The doc appears under **Shared with me** with a *View only* badge, and the editor is read-only.
4. As Alice, change Bob to **Can edit**. Bob can now edit, but still can't share or delete.
5. Drop a file from [`samples/`](samples) onto **Import a file** to turn it into a new document.
6. **Conflicts:** open the Welcome doc as Bob in one browser and as Alice in a private window. Edit in one and the other updates within ~4 s. Edit in both at the same moment and the second save shows the conflict banner instead of overwriting.

## Features

- **Documents:** create, rename (inline title), edit, delete (owner only). Autosave with a debounce plus a status indicator (Saving… / Saved / error with Retry). Ctrl+S saves immediately, and the browser warns before you leave with unsaved changes.
- **Rich text (Tiptap):** H1–H3, bold, italic, underline, strikethrough, links, bulleted and numbered lists, quotes, code blocks, dividers, alignment, undo/redo. Markdown shortcuts work too (`# `, `- `, `1. `, `**bold**`).
- **File import:** `.txt`, `.md`/`.markdown` and `.docx`, **max 2 MB**, each becomes a new editable document. The title comes from the file's first heading, or the filename if it has none. Images inside `.docx` files are dropped. Other file types are rejected with a clear message.
- **Conflict-safe saving and live updates:** every save carries the version it was based on. If someone else saved first, the server returns **409** instead of overwriting them. The editor shows who changed it, with **Load their version** / **Keep mine**. Idle editors poll every 4 s and pull in other people's saves automatically, with a toast. Viewers see edits appear live.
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
| `npm test` | Vitest suite (19 tests): access rules, document/sharing/conflict service against in-memory Postgres, file import |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |
| `npm run build && npm start` | Production build |
| `node scripts/make-sample-docx.mjs` | Regenerates `samples/project-update.docx` |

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
    docs/[id]/            Editor page, toolbar, share dialog
    dashboard.tsx         Document list, create, import dropzone
    login/                Mock sign-in
  server/                 Business logic (framework-agnostic, unit-tested)
    access.ts             Role → permission rules
    documents.ts          Document + sharing service (all access checks live here)
    import.ts             File → sanitized HTML conversion
    sanitize.ts           HTML allowlist
    validation.ts         Zod schemas
  db/                     Drizzle schema, connection, bootstrap + seed
tests/                    Vitest suites
samples/                  Example files for the import feature
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions and [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used.
