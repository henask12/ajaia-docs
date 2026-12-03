"use client";

import TextAlign from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import clsx from "clsx";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Eye,
  GitMerge,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Share2,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessBadge, Avatar, Logo } from "@/components/ui";
import type { User } from "@/db/schema";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/time";
import type { DocDetail, SaveResult } from "@/server/documents";
import { ShareDialog } from "./share-dialog";
import { Toolbar } from "./toolbar";

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
type Conflict = { who: string; latestVersion: number };
const SAVE_DELAY_MS = 800;
/** How often an idle editor checks for other people's saves. */
const POLL_MS = 4000;

export function DocEditor({ doc, user }: { doc: DocDetail; user: User }) {
  const canEdit = doc.access !== "viewer";
  const isOwner = doc.access === "owner";

  const [title, setTitle] = useState(doc.title);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState(doc.updatedAt);
  const [shareOpen, setShareOpen] = useState(false);
  const [conflictInfo, setConflictInfo] = useState<Conflict | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Pending changes not yet sent, plus a guard so saves never overlap.
  const pending = useRef<{ title?: string; content?: string }>({});
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The server version our local copy is based on. Sent with every save. */
  const version = useRef(doc.version);
  /** While a conflict is unresolved, autosave pauses so we never overwrite blindly. */
  const blocked = useRef(false);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inFlight.current || blocked.current) return;

    inFlight.current = true;
    // Keep sending until nothing new was typed while the last request was in flight.
    while (Object.keys(pending.current).length > 0) {
      const patch = pending.current;
      pending.current = {};
      setSaveState("saving");
      try {
        const res = await api<SaveResult>(`/api/documents/${doc.id}`, {
          method: "PATCH",
          json: { ...patch, baseVersion: version.current },
        });
        version.current = res.version;
        setLastSaved(res.updatedAt);
        setSaveError(null);
        setSaveState("saved");
      } catch (e) {
        // Put the failed patch back (newer edits win) so nothing typed is lost.
        pending.current = { ...patch, ...pending.current };
        if (e instanceof ApiError && e.status === 409) {
          const by = e.data.updatedBy as { name?: string } | null;
          blocked.current = true;
          setConflictInfo({ who: by?.name ?? "someone else", latestVersion: Number(e.data.latestVersion) });
          setSaveState("conflict");
        } else {
          setSaveError((e as Error).message);
          setSaveState("error");
        }
        break;
      }
    }
    inFlight.current = false;
  }, [doc.id]);

  const queue = useCallback(
    (patch: { title?: string; content?: string }) => {
      pending.current = { ...pending.current, ...patch };
      if (blocked.current) return; // keep collecting edits; the conflict banner decides what happens
      setSaveState("dirty");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: canEdit,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: !canEdit, autolink: true, defaultProtocol: "https" },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: canEdit ? "Start writing… (try # for a heading, - for a list)" : "" }),
    ],
    content: doc.content,
    editorProps: { attributes: { class: "doc-prose", "aria-label": "Document body" } },
    onUpdate: ({ editor }) => queue({ content: editor.getHTML() }),
  });

  // Ctrl/Cmd+S saves immediately; warn before leaving with unsaved changes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flush();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length > 0 || inFlight.current) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flush]);

  // Save anything outstanding when navigating away inside the app.
  useEffect(() => () => void flush(), [flush]);

  /** Replace local content with the server's latest copy, without touching undo history. */
  const applyRemote = useCallback(
    (latest: DocDetail) => {
      if (!editor) return;
      const { from, to } = editor.state.selection;
      editor.chain().setMeta("addToHistory", false).setContent(latest.content, { emitUpdate: false }).run();
      const max = editor.state.doc.content.size;
      editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
      setTitle(latest.title);
      setLastSaved(latest.updatedAt);
      version.current = latest.version;
    },
    [editor],
  );

  // Live updates: while this tab is idle, pick up other people's saves.
  useEffect(() => {
    if (!editor) return;
    const id = setInterval(async () => {
      const idle = () =>
        document.visibilityState === "visible" &&
        !blocked.current &&
        !inFlight.current &&
        Object.keys(pending.current).length === 0;
      if (!idle()) return;
      try {
        const { document: latest } = await api<{ document: DocDetail }>(`/api/documents/${doc.id}`);
        // Re-check: the user may have started typing while the request was in flight.
        if (latest.version <= version.current || !idle()) return;
        applyRemote(latest);
        const who = latest.updatedBy?.id === user.id ? "your other tab" : (latest.updatedBy?.name ?? "a collaborator");
        setToast(`Updated with changes from ${who}`);
      } catch {
        // Ignore transient polling errors; the next tick retries.
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [editor, doc.id, user.id, applyRemote]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  /** Conflict option 1: drop local edits and load the latest version. */
  async function loadTheirs() {
    const { document: latest } = await api<{ document: DocDetail }>(`/api/documents/${doc.id}`);
    pending.current = {};
    applyRemote(latest);
    blocked.current = false;
    setConflictInfo(null);
    setSaveState("saved");
  }

  /** Conflict option 2: rebase on the latest version and save local edits over it. */
  async function keepMine() {
    if (!conflictInfo || !editor) return;
    version.current = conflictInfo.latestVersion;
    pending.current = { title: title.trim() || doc.title, content: editor.getHTML() };
    blocked.current = false;
    setConflictInfo(null);
    await flush();
  }

  function onTitleChange(value: string) {
    setTitle(value);
    if (value.trim()) queue({ title: value.trim() });
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-ink-950/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4">
          <Link href="/" aria-label="Back to workspace" className="focus-ring grid size-9 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-fg">
            <ArrowLeft className="size-4.5" />
          </Link>
          <Link href="/" className="focus-ring hidden rounded-lg md:block">
            <Logo className="[&>span:last-child]:hidden" />
          </Link>
          <div className="min-w-0 flex-1">
            <input
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              onBlur={() => {
                if (!title.trim()) setTitle(doc.title);
                void flush();
              }}
              onKeyDown={(e) => e.key === "Enter" && editor?.commands.focus("start")}
              readOnly={!canEdit}
              maxLength={200}
              aria-label="Document title"
              className="focus-ring w-full truncate rounded-md bg-transparent px-2 py-1 text-[15px] font-medium text-white outline-none transition hover:bg-white/[0.04] focus:bg-white/[0.05] read-only:hover:bg-transparent"
            />
            <div className="flex items-center gap-2 px-2">
              <SaveIndicator state={saveState} lastSaved={lastSaved} error={saveError} onRetry={flush} canEdit={canEdit} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AccessBadge access={doc.access} className="hidden sm:inline-flex" />
            {!isOwner && (
              <span className="hidden items-center gap-2 text-xs text-muted lg:flex">
                <Avatar name={doc.owner.name} color={doc.owner.color} size="sm" />
                Shared by {doc.owner.name.split(" ")[0]}
              </span>
            )}
            {isOwner && (
              <button onClick={() => setShareOpen(true)} className="btn-primary focus-ring flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white">
                <Share2 className="size-4" /> Share
              </button>
            )}
            {isOwner && <DocMenu docId={doc.id} />}
            <span className="ml-1 hidden sm:block">
              <Avatar name={user.name} color={user.color} size="sm" />
            </span>
          </div>
        </div>
        {canEdit && editor && (
          <div className="border-t border-line">
            <div className="mx-auto max-w-7xl px-4 py-2">
              <Toolbar editor={editor} />
            </div>
          </div>
        )}
      </header>

      {conflictInfo && (
        <div
          role="alert"
          className="rise mx-auto mt-6 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100 shadow-[0_0_40px_-12px_rgba(251,113,133,0.6)]"
        >
          <GitMerge className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">{conflictInfo.who}</strong> saved a newer version while you were editing.
            Your changes are kept here and haven&apos;t been saved.
          </span>
          <button onClick={loadTheirs} className="focus-ring rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10">
            Load their version
          </button>
          <button onClick={keepMine} className="btn-primary focus-ring rounded-lg px-3 py-1.5 text-xs font-medium text-white">
            Keep mine
          </button>
        </div>
      )}

      {toast && (
        <div aria-live="polite" className="glass rise fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm text-cyan-100 shadow-[0_10px_40px_-10px_rgba(34,211,238,0.6)]">
          <RefreshCw className="size-4 text-cyan-300" /> {toast}
        </div>
      )}

      {!canEdit && (
        <div className="mx-auto mt-6 flex w-full max-w-3xl items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-100">
          <Eye className="size-4" /> You have view-only access. Ask {doc.owner.name.split(" ")[0]} for edit access to make changes.
        </div>
      )}

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-32 pt-8">
        <article className="glass rise rounded-2xl px-6 py-10 shadow-[0_30px_80px_-40px_rgba(139,92,246,0.45)] sm:px-14 sm:py-14">
          {editor ? <EditorContent editor={editor} /> : <EditorSkeleton />}
        </article>
      </main>

      {isOwner && shareOpen && <ShareDialog docId={doc.id} owner={doc.owner} onClose={() => setShareOpen(false)} />}
    </div>
  );
}

function SaveIndicator({
  state,
  lastSaved,
  error,
  onRetry,
  canEdit,
}: {
  state: SaveState;
  lastSaved: string;
  error: string | null;
  onRetry: () => void;
  canEdit: boolean;
}) {
  // Re-render periodically so "2 minutes ago" stays honest.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const base = "flex items-center gap-1.5 font-mono text-[11px]";
  if (!canEdit) return <span className={clsx(base, "text-faint")}>Last edited {timeAgo(lastSaved)}</span>;
  if (state === "saving" || state === "dirty")
    return (
      <span className={clsx(base, "text-cyan-200/80")} aria-live="polite">
        <span className="pulse-dot size-1.5 rounded-full bg-cyan-300" /> {state === "saving" ? "Saving…" : "Unsaved changes"}
      </span>
    );
  if (state === "conflict")
    return (
      <span className={clsx(base, "text-rose-300")}>
        <GitMerge className="size-3.5" /> Not saved · newer version exists
      </span>
    );
  if (state === "error")
    return (
      <span className={clsx(base, "text-rose-300")} role="alert">
        <AlertTriangle className="size-3.5" /> {error ?? "Couldn't save"} ·
        <button onClick={onRetry} className="underline underline-offset-2 hover:text-rose-200">
          Retry
        </button>
      </span>
    );
  return (
    <span className={clsx(base, "text-emerald-300/80")} aria-live="polite">
      <Check className="size-3.5" /> Saved · {timeAgo(lastSaved)}
    </span>
  );
}

function DocMenu({ docId }: { docId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setConfirming(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/documents/${docId}`, { method: "DELETE" });
      router.replace("/");
      router.refresh();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="More actions"
        className="focus-ring grid size-9 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-fg"
      >
        <MoreHorizontal className="size-4.5" />
      </button>
      {open && (
        <div className="glass rise absolute right-0 mt-2 w-56 rounded-xl p-1.5 shadow-2xl shadow-black/60">
          <button
            onClick={() => (confirming ? remove() : setConfirming(true))}
            disabled={busy}
            className={clsx(
              "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition",
              confirming ? "bg-rose-500/15 text-rose-200" : "text-rose-300 hover:bg-rose-500/10",
            )}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            {confirming ? "Click again to delete forever" : "Delete document"}
          </button>
        </div>
      )}
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      {[70, 95, 88, 60].map((w, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-white/5" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}
