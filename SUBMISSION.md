# Submission: Ajaia Docs

| Item | Location |
|---|---|
| Source code | this folder (`src/`, `tests/`, `scripts/`) |
| Setup and run instructions | [README.md](README.md) |
| Architecture note | [ARCHITECTURE.md](ARCHITECTURE.md) |
| AI workflow note | [AI_WORKFLOW.md](AI_WORKFLOW.md) |
| Live product URL | _add your Vercel URL_ (also in README) |
| Walkthrough video URL | [VIDEO_URL.txt](VIDEO_URL.txt) |
| Sample files for import | [`samples/`](samples): `.md`, `.txt`, `.docx` |
| Automated tests | [`tests/`](tests): run with `npm test` |

## Test accounts

Mocked sign-in, no passwords: **Alice** (`alice@ajaia.dev`), **Bob** (`bob@ajaia.dev`), **Carol** (`carol@ajaia.dev`). A seeded "Welcome" doc is owned by Alice and shared with Bob (editor) and Carol (viewer).

## Status

**Working end to end:** create, rename, edit, delete; rich text (headings, bold, italic, underline, lists and more); autosave and reopen with formatting preserved; `.txt`/`.md`/`.docx` import; share by email as editor or viewer, change role, revoke; owned vs. shared views; server-side access control; **conflict-safe saving (409 on stale writes, with Load theirs / Keep mine) and live updates of other people's saves**; validation and error states; 19 automated tests.

**Intentionally not built:** character-level real-time co-editing (CRDT), comments, version history, real auth, export.

**Next 2–4 hours:** version history (built on the existing version counter), presence indicators, Markdown/PDF export, real auth with pending invites, and a Playwright end-to-end test of sharing. See ARCHITECTURE.md.
