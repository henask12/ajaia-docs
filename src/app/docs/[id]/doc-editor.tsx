"use client";

import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import clsx from "clsx";
import { ArrowLeft, Eye, GitMerge, History, Loader2, MessageSquare, MessageSquarePlus, RefreshCw, RotateCcw, Share2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { AccessBadge, Avatar, Logo } from "@/components/ui";
import type { User } from "@/db/schema";
import { api } from "@/lib/api";
import type { DocDetail, SaveResult } from "@/server/documents";
import type { VersionDetail } from "@/server/versions";
import { ANCHOR_CLICK_EVENT, CommentAnchors, type AnchorText } from "./comment-anchors";
import { CommentsPanel } from "./comments-panel";
import { DocMenu } from "./doc-menu";
import { Outline, WordCount } from "./doc-insights";
import { EditorSkeleton, IconToggle, SaveIndicator } from "./editor-chrome";
import { describeVersion, HistoryPanel } from "./history-panel";
import { PresenceAvatars } from "./presence-avatars";
import { ShareDialog } from "./share-dialog";
import { Toolbar } from "./toolbar";
import { useAutosave } from "./use-autosave";
import { useCollaboration } from "./use-collaboration";
import { useComments } from "./use-comments";
import { useSelectionQuote } from "./use-selection-quote";

type Panel = "comments" | "history" | null;
type Snapshot = { title: string; content: string; version: number; updatedAt: string };

/**
 * The document page. Behaviour lives in hooks; this component wires them together and lays out the page:
 * - useAutosave:       debounced saves, version-checked (409 → conflict banner)
 * - useCollaboration:  4 s heartbeat → presence avatars + pulling in other people's saves
 * - useComments:       threads, highlights in the text, detached detection
 * - useSelectionQuote: floating "Comment" button over selected text
 */
export function DocEditor({ doc, user }: { doc: DocDetail; user: User }) {
  const canEdit = doc.access !== "viewer";
  const isOwner = doc.access === "owner";

  const [title, setTitle] = useState(doc.title);
  const [panel, setPanel] = useState<Panel>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingComment, setPendingComment] = useState<AnchorText | null>(null);
  const [preview, setPreview] = useState<VersionDetail | null>(null);
  const [restoring, setRestoring] = useState(false);

  const autosave = useAutosave(doc.id, { version: doc.version, updatedAt: doc.updatedAt });

  const editor = useEditor({
    immediatelyRender: false,
    editable: canEdit,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: !canEdit, autolink: true, defaultProtocol: "https" },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight,
      Placeholder.configure({ placeholder: canEdit ? "Start writing… (try # for a heading, - for a list)" : "" }),
      CommentAnchors,
    ],
    content: doc.content,
    editorProps: { attributes: { class: "doc-prose", "aria-label": "Document body" } },
    onUpdate: ({ editor }) => autosave.queue({ content: editor.getHTML() }),
  });

  /** Replace local content with a server copy, without touching undo history or losing the cursor. */
  const applySnapshot = useCallback(
    (snap: Snapshot) => {
      if (!editor) return;
      const { from, to } = editor.state.selection;
      editor.chain().setMeta("addToHistory", false).setContent(snap.content, { emitUpdate: false }).run();
      const max = editor.state.doc.content.size;
      editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
      setTitle(snap.title);
      autosave.markSynced(snap.version, snap.updatedAt);
    },
    [editor, autosave],
  );

  const { viewers, commentsStamp } = useCollaboration({
    docId: doc.id,
    enabled: !!editor,
    autosave,
    onRemoteChange: (latest) => {
      applySnapshot(latest);
      const who = latest.updatedBy?.id === user.id ? "your other tab" : (latest.updatedBy?.name ?? "a collaborator");
      setToast(`Updated with changes from ${who}`);
    },
  });

  const comments = useComments({
    docId: doc.id,
    stamp: commentsStamp,
    editor,
    contentKey: `${autosave.version}:${autosave.saveState}`,
  });
  const selection = useSelectionQuote(editor, !preview);

  // ---------------------------------------------------------------- comments
  function openThread(id: string | null, scroll = true) {
    comments.setActiveId(id);
    if (!id) return;
    setPanel("comments");
    if (scroll) comments.scrollToThread(id);
  }
  // Clicking highlighted text in the document opens its thread.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onClick = (e: Event) => openThread((e as CustomEvent<string>).detail, false);
    dom.addEventListener(ANCHOR_CLICK_EVENT, onClick);
    return () => dom.removeEventListener(ANCHOR_CLICK_EVENT, onClick);
  });

  function startComment(anchor: AnchorText) {
    setPendingComment(anchor);
    comments.setActiveId(null);
    setPanel("comments");
    selection.clear();
  }

  function startCommentFromSelection() {
    const q = selection.read();
    if (q) startComment(q);
    else setToast("Select some text to comment on");
  }

  // Ctrl/Cmd+Alt+M: comment on the selection (Google Docs' shortcut).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        startCommentFromSelection();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------------------------------------------------------------- conflicts
  async function loadTheirs() {
    const { document: latest } = await api<{ document: DocDetail }>(`/api/documents/${doc.id}`);
    autosave.discardLocal();
    applySnapshot(latest);
  }

  async function keepMine() {
    if (!editor) return;
    await autosave.keepLocal({ title: title.trim() || doc.title, content: editor.getHTML() });
  }

  // ---------------------------------------------------------------- version history
  async function restorePreview() {
    if (!preview) return;
    setRestoring(true);
    try {
      await autosave.flush(); // never drop unsaved typing on the floor
      const res = await api<SaveResult & { title: string; content: string }>(
        `/api/documents/${doc.id}/versions/${preview.id}/restore`,
        { method: "POST" },
      );
      applySnapshot(res);
      setPreview(null);
      setToast("Version restored. The previous state is still in history.");
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setRestoring(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  function onTitleChange(value: string) {
    setTitle(value);
    if (value.trim()) autosave.queue({ title: value.trim() });
  }

  const togglePanel = (p: Exclude<Panel, null>) => setPanel((cur) => (cur === p ? null : p));

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-ink-950/75 backdrop-blur-xl print:hidden">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-2 px-4 sm:gap-3">
          <Link href="/" aria-label="Back to workspace" className="focus-ring grid size-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-overlay/5 hover:text-fg">
            <ArrowLeft className="size-4.5" />
          </Link>
          <Link href="/" className="focus-ring hidden shrink-0 rounded-lg md:block">
            <Logo className="[&>span:last-child]:hidden" />
          </Link>
          <div className="min-w-0 flex-1">
            <input
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              onBlur={() => {
                if (!title.trim()) setTitle(doc.title);
                void autosave.flush();
              }}
              onKeyDown={(e) => e.key === "Enter" && editor?.commands.focus("start")}
              readOnly={!canEdit || !!preview}
              maxLength={200}
              aria-label="Document title"
              className="focus-ring w-full truncate rounded-md bg-transparent px-2 py-1 text-[15px] font-medium text-strong outline-none transition hover:bg-overlay/[0.04] focus:bg-overlay/[0.05] read-only:hover:bg-transparent"
            />
            <div className="flex items-center gap-2 px-2">
              <SaveIndicator
                state={autosave.saveState}
                lastSaved={autosave.lastSaved}
                error={autosave.saveError}
                onRetry={autosave.flush}
                canEdit={canEdit}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PresenceAvatars viewers={viewers} />
            <span className="hidden sm:contents">
              <AccessBadge access={doc.access} />
            </span>
            {!isOwner && (
              <span className="hidden items-center gap-2 text-xs text-muted xl:flex">
                <Avatar name={doc.owner.name} color={doc.owner.color} size="sm" />
                Shared by {doc.owner.name.split(" ")[0]}
              </span>
            )}
            <IconToggle
              label={`Comments${comments.openCount ? ` (${comments.openCount} open)` : ""}`}
              active={panel === "comments"}
              onClick={() => togglePanel("comments")}
              badge={comments.openCount}
            >
              <MessageSquare className="size-4.5" />
            </IconToggle>
            <span className="hidden sm:contents">
              <IconToggle label="Version history" active={panel === "history"} onClick={() => togglePanel("history")}>
                <History className="size-4.5" />
              </IconToggle>
            </span>
            {isOwner && (
              <button
                onClick={() => setShareOpen(true)}
                aria-label="Share"
                className="btn-primary focus-ring flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-white sm:px-4"
              >
                <Share2 className="size-4" /> <span className="hidden sm:inline">Share</span>
              </button>
            )}
            <DocMenu docId={doc.id} isOwner={isOwner} beforeExport={autosave.flush} onHistory={() => setPanel("history")} />
            <ThemeToggle className="hidden sm:grid" />
            <span className="ml-1 hidden sm:block">
              <Avatar name={user.name} color={user.color} size="sm" />
            </span>
          </div>
        </div>
        {canEdit && editor && !preview && (
          <div className="border-t border-line">
            <div className="mx-auto max-w-[1500px] px-4 py-2">
              <Toolbar editor={editor} onComment={startCommentFromSelection} />
            </div>
          </div>
        )}
      </header>

      <div className="mx-auto flex w-full max-w-[1500px] flex-1 gap-6 px-4">
        {/* Outline rail (wide screens) */}
        <aside className="hidden w-52 shrink-0 xl:block print:hidden">
          <div className="sticky top-36 pt-10">{editor && <Outline editor={editor} />}</div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-3xl pb-24 pt-6">
            {autosave.conflict && (
              <Banner tone="rose" icon={GitMerge} role="alert">
                <span className="min-w-0 flex-1">
                  <strong className="font-semibold">{autosave.conflict.who}</strong> saved a newer version while you were
                  editing. Your changes are kept here and haven&apos;t been saved.
                </span>
                <button onClick={loadTheirs} className="focus-ring rounded-lg border border-overlay/15 px-3 py-1.5 text-xs font-medium text-strong hover:bg-overlay/10">
                  Load their version
                </button>
                <button onClick={keepMine} className="btn-primary focus-ring rounded-lg px-3 py-1.5 text-xs font-medium text-white">
                  Keep mine
                </button>
              </Banner>
            )}

            {preview && (
              <Banner tone="violet" icon={History}>
                <span className="min-w-0 flex-1">
                  Previewing <strong>{new Date(preview.updatedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}</strong>
                  {preview.author && <> by {preview.author.name}</>} · {describeVersion(preview).text}
                </span>
                <button onClick={() => setPreview(null)} className="focus-ring rounded-lg border border-overlay/15 px-3 py-1.5 text-xs font-medium text-strong hover:bg-overlay/10">
                  Back to current
                </button>
                {canEdit && (
                  <button
                    onClick={restorePreview}
                    disabled={restoring || !!autosave.conflict}
                    className="btn-primary focus-ring flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {restoring ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                    Restore this version
                  </button>
                )}
              </Banner>
            )}

            {!canEdit && !preview && (
              <Banner tone="amber" icon={Eye}>
                <span>
                  You have view-only access, but you can still <strong>comment</strong>: select text, then click Comment.
                </span>
              </Banner>
            )}

            <article className="doc-sheet glass rise rounded-2xl px-6 py-10 shadow-[0_30px_80px_-40px_rgba(139,92,246,0.45)] sm:px-14 sm:py-14">
              {preview && (
                <div className="doc-prose" aria-label={`Version preview: ${preview.title}`}>
                  <h1 className="!mt-0 mb-6 border-b border-line pb-4 !text-base font-mono !font-normal uppercase tracking-wider text-violet-200/80">
                    {preview.title}
                  </h1>
                  {/* Stored HTML is sanitized server-side against the editor's allowlist on every write. */}
                  <div dangerouslySetInnerHTML={{ __html: preview.content }} />
                </div>
              )}
              <div className={clsx(preview && "hidden")}>{editor ? <EditorContent editor={editor} /> : <EditorSkeleton />}</div>
            </article>

            <div className="mt-3 flex justify-between px-2 print:hidden">
              {editor && <WordCount editor={editor} />}
              <span className="font-mono text-[11px] text-faint">v{autosave.version}</span>
            </div>
          </div>
        </main>

        {/* Comments / History side panel: docked on large screens, a drawer on small ones */}
        {panel && (
          <>
            <div className="fixed inset-0 z-40 scrim backdrop-blur-sm lg:hidden" onClick={() => setPanel(null)} />
            <aside className="glass panel-drawer fixed inset-y-0 right-0 z-50 w-[360px] max-w-[92vw] lg:sticky lg:top-32 lg:z-auto lg:mt-6 lg:h-[calc(100vh-9rem)] lg:max-w-none lg:shrink-0 lg:rounded-2xl print:hidden">
              {panel === "comments" ? (
                <CommentsPanel
                  docId={doc.id}
                  user={user}
                  access={doc.access}
                  threads={comments.threads}
                  detachedIds={comments.detachedIds}
                  pending={pendingComment}
                  onCancelPending={() => setPendingComment(null)}
                  activeId={comments.activeId}
                  onActivate={(id) => openThread(id)}
                  onChanged={comments.reload}
                  onClose={() => setPanel(null)}
                />
              ) : (
                <HistoryPanel
                  docId={doc.id}
                  currentVersion={autosave.version}
                  previewId={preview?.id ?? null}
                  onPreview={setPreview}
                  onClose={() => {
                    setPanel(null);
                    setPreview(null);
                  }}
                />
              )}
            </aside>
          </>
        )}
      </div>

      {/* Floating "Comment" button over a text selection (works for viewers too) */}
      {selection.popover && !preview && (
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => startComment(selection.popover!)}
          style={{ top: selection.popover.top, left: selection.popover.left }}
          className="btn-primary focus-ring fixed z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white print:hidden"
        >
          <MessageSquarePlus className="size-3.5" /> Comment
        </button>
      )}

      {toast && (
        <div aria-live="polite" className="glass rise fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm text-cyan-100 shadow-[0_10px_40px_-10px_rgba(34,211,238,0.6)] print:hidden">
          <RefreshCw className="size-4 text-cyan-300" /> {toast}
        </div>
      )}

      {isOwner && shareOpen && <ShareDialog docId={doc.id} owner={doc.owner} onClose={() => setShareOpen(false)} />}
    </div>
  );
}

const BANNER_TONES = {
  rose: "border-rose-400/30 bg-rose-500/10 text-rose-100 shadow-[0_0_40px_-12px_rgba(251,113,133,0.6)]",
  violet: "border-violet-400/35 bg-violet-500/10 text-violet-100",
  amber: "border-amber-400/25 bg-amber-500/10 text-amber-100",
} as const;

function Banner({
  tone,
  icon: Icon,
  role,
  children,
}: {
  tone: keyof typeof BANNER_TONES;
  icon: typeof Eye;
  role?: "alert";
  children: React.ReactNode;
}) {
  return (
    <div role={role} className={clsx("rise mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm print:hidden", BANNER_TONES[tone])}>
      <Icon className="size-4 shrink-0" />
      {children}
    </div>
  );
}
