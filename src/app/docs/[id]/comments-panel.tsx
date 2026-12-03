"use client";

import clsx from "clsx";
import { Check, CornerDownRight, Loader2, MessageSquare, RotateCcw, Send, Trash2, Unlink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import type { User } from "@/db/schema";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/time";
import type { Access } from "@/server/access";
import type { CommentEntry, CommentThread } from "@/server/comments";
import { PanelHeader } from "./history-panel";

export type PendingComment = { quote: string; occurrence: number; prefix: string; suffix: string };

export function CommentsPanel({
  docId,
  user,
  access,
  threads,
  detachedIds,
  pending,
  onCancelPending,
  activeId,
  onActivate,
  onChanged,
  onClose,
}: {
  docId: string;
  user: User;
  access: Access;
  threads: CommentThread[] | null;
  detachedIds: Set<string>;
  pending: PendingComment | null;
  onCancelPending: () => void;
  activeId: string | null;
  onActivate: (id: string | null) => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [chosenFilter, setFilter] = useState<"open" | "resolved">("open");
  const [error, setError] = useState<string | null>(null);
  // While writing a new comment, always show the "Open" tab (that's where it will land).
  const filter = pending ? "open" : chosenFilter;
  const open = threads?.filter((t) => !t.resolved) ?? [];
  const resolved = threads?.filter((t) => t.resolved) ?? [];
  const shown = filter === "open" ? open : resolved;

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PanelHeader icon={MessageSquare} title="Comments" onClose={onClose} />
      <div className="flex gap-1 px-4 pb-3" role="tablist">
        {(
          [
            ["open", `Open · ${open.length}`],
            ["resolved", `Resolved · ${resolved.length}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={clsx(
              "focus-ring rounded-lg px-2.5 py-1 font-mono text-[11px] transition",
              filter === id ? "bg-overlay/10 text-strong" : "text-muted hover:text-fg",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-6">
        {pending && (
          <Composer
            quote={pending.quote}
            placeholder="Add a comment…"
            user={user}
            autoFocus
            onCancel={onCancelPending}
            onSubmit={(body) =>
              run(async () => {
                const { comment } = await api<{ comment: CommentEntry }>(`/api/documents/${docId}/comments`, {
                  method: "POST",
                  json: { body, quote: pending.quote, occurrence: pending.occurrence, prefix: pending.prefix, suffix: pending.suffix },
                });
                onCancelPending();
                onActivate(comment.id);
              })
            }
          />
        )}
        {error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
        {threads === null && (
          <p className="flex items-center gap-2 px-1 py-3 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> Loading comments…
          </p>
        )}
        {threads !== null && shown.length === 0 && !pending && (
          <div className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
            {filter === "open" ? (
              <>
                No open comments.
                <br />
                <span className="text-faint">Select text in the document, then click “Comment”.</span>
              </>
            ) : (
              "No resolved comments."
            )}
          </div>
        )}
        {shown.map((t) => (
          <Thread
            key={t.id}
            thread={t}
            user={user}
            access={access}
            active={activeId === t.id}
            detached={detachedIds.has(t.id)}
            onActivate={() => onActivate(t.id)}
            onReply={(body) => run(() => api(`/api/documents/${docId}/comments`, { method: "POST", json: { body, parentId: t.id } }))}
            onResolve={(resolved) =>
              run(async () => {
                await api(`/api/documents/${docId}/comments/${t.id}`, { method: "PATCH", json: { resolved } });
                if (resolved && activeId === t.id) onActivate(null);
              })
            }
            onDelete={(id) => run(() => api(`/api/documents/${docId}/comments/${id}`, { method: "DELETE" }))}
          />
        ))}
      </div>
    </div>
  );
}

function Thread({
  thread,
  user,
  access,
  active,
  detached,
  onActivate,
  onReply,
  onResolve,
  onDelete,
}: {
  thread: CommentThread;
  user: User;
  access: Access;
  active: boolean;
  detached: boolean;
  onActivate: () => void;
  onReply: (body: string) => Promise<void>;
  onResolve: (resolved: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const canResolve = thread.author.id === user.id || access !== "viewer";
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  return (
    <div
      ref={ref}
      onClick={onActivate}
      className={clsx(
        "cursor-pointer rounded-xl border p-3 transition",
        active ? "border-amber-300/50 bg-amber-400/[0.06] shadow-[0_0_30px_-12px_rgba(251,191,36,0.6)]" : "border-line bg-overlay/[0.02] hover:border-line-strong",
        thread.resolved && "opacity-75",
      )}
    >
      <div
        className={clsx(
          "mb-2 line-clamp-2 border-l-2 pl-2 text-xs",
          detached ? "border-overlay/20 text-faint line-through" : "border-amber-300/70 text-amber-100/80",
        )}
      >
        “{thread.quote}”
      </div>
      {detached && (
        <p className="-mt-1 mb-2 flex items-center gap-1 text-[11px] text-faint">
          <Unlink className="size-3" /> The commented text was edited or removed
        </p>
      )}
      <Entry entry={thread} canDelete={thread.author.id === user.id || access === "owner"} onDelete={() => onDelete(thread.id)}>
        {canResolve && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              void onResolve(!thread.resolved);
            }}
            title={thread.resolved ? "Re-open" : "Resolve"}
            aria-label={thread.resolved ? "Re-open thread" : "Resolve thread"}
            className="focus-ring grid size-6 place-items-center rounded-md text-muted hover:bg-emerald-500/15 hover:text-emerald-200"
          >
            {thread.resolved ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5" />}
          </button>
        )}
      </Entry>
      {thread.replies.length > 0 && (
        <div className="mt-2 space-y-2 border-l border-line pl-3">
          {thread.replies.map((r) => (
            <Entry key={r.id} entry={r} canDelete={false} />
          ))}
        </div>
      )}
      {active && !thread.resolved && (
        <div className="mt-2" onClick={(e) => e.stopPropagation()}>
          <Composer placeholder="Reply…" user={user} compact onSubmit={onReply} />
        </div>
      )}
    </div>
  );
}

function Entry({
  entry,
  canDelete,
  onDelete,
  children,
}: {
  entry: CommentEntry;
  canDelete: boolean;
  onDelete?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <Avatar name={entry.author.name} color={entry.author.color} size="sm" className="ring-0" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[13px] font-medium text-strong">{entry.author.name}</p>
          <p className="font-mono text-[10.5px] text-faint">{timeAgo(entry.createdAt)}</p>
        </div>
        {children}
        {canDelete && onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (confirm("Delete this comment thread?")) onDelete();
            }}
            title="Delete"
            aria-label="Delete thread"
            className="focus-ring grid size-6 place-items-center rounded-md text-muted hover:bg-rose-500/15 hover:text-rose-200"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-fg">{entry.body}</p>
    </div>
  );
}

function Composer({
  quote,
  placeholder,
  user,
  compact,
  autoFocus,
  onSubmit,
  onCancel,
}: {
  quote?: string;
  placeholder: string;
  user: User;
  compact?: boolean;
  autoFocus?: boolean;
  onSubmit: (body: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit(body.trim());
      setBody("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={clsx(!compact && "rounded-xl border border-amber-300/40 bg-amber-400/[0.05] p-3")}>
      {quote && <div className="mb-2 line-clamp-3 border-l-2 border-amber-300/70 pl-2 text-xs text-amber-100/80">“{quote}”</div>}
      <div className="flex items-start gap-2">
        {!compact && <Avatar name={user.name} color={user.color} size="sm" className="ring-0" />}
        {compact && <CornerDownRight className="mt-2 size-3.5 shrink-0 text-faint" />}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit();
            if (e.key === "Escape") onCancel?.();
          }}
          placeholder={placeholder}
          autoFocus={autoFocus}
          maxLength={2000}
          rows={compact ? 1 : 2}
          aria-label={placeholder}
          className="focus-ring min-h-[34px] w-full resize-y rounded-lg border border-line bg-ink-950/60 px-2.5 py-1.5 text-sm outline-none placeholder:text-faint focus:border-violet-400/50"
        />
      </div>
      <div className="mt-2 flex items-center justify-end gap-2">
        <span className="mr-auto font-mono text-[10px] text-faint">Ctrl+Enter to post</span>
        {onCancel && (
          <button onClick={onCancel} className="focus-ring rounded-lg px-2.5 py-1 text-xs text-muted hover:text-fg">
            Cancel
          </button>
        )}
        <button
          onClick={() => void submit()}
          disabled={!body.trim() || busy}
          className="btn-primary focus-ring flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {compact ? "Reply" : "Comment"}
        </button>
      </div>
    </div>
  );
}
