"use client";

import clsx from "clsx";
import { AlertTriangle, Check, GitMerge } from "lucide-react";
import { useEffect, useState } from "react";
import { timeAgo } from "@/lib/time";
import type { SaveState } from "./use-autosave";

/** "Saving… / Saved · 2 minutes ago / Couldn't save · Retry" under the title. */
export function SaveIndicator({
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

  const base = "flex min-w-0 items-center gap-1.5 truncate whitespace-nowrap font-mono text-[11px]";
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

/** Square icon button that toggles a side panel, with an optional count badge. */
export function IconToggle({
  label,
  active,
  onClick,
  badge,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={clsx(
        "focus-ring relative grid size-9 place-items-center rounded-lg transition",
        active ? "bg-violet-500/20 text-violet-100" : "text-muted hover:bg-overlay/5 hover:text-fg",
      )}
    >
      {children}
      {!!badge && (
        <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-amber-400 px-1 font-mono text-[9.5px] font-bold leading-4 text-[#05060a]">
          {badge}
        </span>
      )}
    </button>
  );
}

export function EditorSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      {[70, 95, 88, 60].map((w, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-overlay/5" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}
