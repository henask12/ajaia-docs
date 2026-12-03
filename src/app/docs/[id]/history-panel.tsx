"use client";

import clsx from "clsx";
import { FilePlus2, History, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui";
import { api } from "@/lib/api";
import type { VersionDetail, VersionSummary } from "@/server/versions";

const dayFmt = new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return dayFmt.format(d);
}

/** Server labels are machine-ish ("Restored version from <ISO>"); make them read nicely. */
export function describeVersion(v: Pick<VersionSummary, "label">) {
  if (!v.label) return { text: "Edited", Icon: null };
  const restored = /^Restored version from (.+)$/.exec(v.label);
  if (restored) {
    const d = new Date(restored[1]);
    return { text: `Restored the version from ${dayLabel(restored[1]).toLowerCase()} ${timeFmt.format(d)}`, Icon: RotateCcw };
  }
  if (v.label.startsWith("Imported")) return { text: v.label, Icon: Upload };
  return { text: v.label, Icon: FilePlus2 };
}

export function HistoryPanel({
  docId,
  currentVersion,
  previewId,
  onPreview,
  onClose,
}: {
  docId: string;
  currentVersion: number;
  previewId: string | null;
  onPreview: (v: VersionDetail | null) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  // Load on open, then refresh (debounced) as new saves land.
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(
      () => {
        api<{ versions: VersionSummary[] }>(`/api/documents/${docId}/versions`)
          .then((r) => !cancelled && (setVersions(r.versions), setError(null)))
          .catch((e) => !cancelled && setError((e as Error).message));
      },
      versions === null ? 0 : 1500,
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the doc version moves
  }, [docId, currentVersion]);

  async function open(v: VersionSummary, isCurrent: boolean) {
    if (isCurrent) return onPreview(null);
    setLoadingId(v.id);
    try {
      const { version } = await api<{ version: VersionDetail }>(`/api/documents/${docId}/versions/${v.id}`);
      onPreview(version);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingId(null);
    }
  }

  const groups: { day: string; items: VersionSummary[] }[] = [];
  for (const v of versions ?? []) {
    const day = dayLabel(v.updatedAt);
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
    groups.at(-1)!.items.push(v);
  }

  return (
    <div className="flex h-full flex-col">
      <PanelHeader icon={History} title="Version history" onClose={onClose} />
      <p className="px-4 pb-3 text-xs text-muted">
        Edits are grouped into sessions. Select one to preview it{previewId ? "" : "; you can restore it from there"}.
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {error && <p className="mx-2 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
        {versions === null && !error && (
          <p className="flex items-center gap-2 px-3 py-4 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> Loading history…
          </p>
        )}
        {versions?.length === 0 && <p className="px-3 py-4 text-sm text-muted">No saved versions yet. They appear as you edit.</p>}
        {groups.map((g) => (
          <section key={g.day} className="mt-2">
            <h3 className="px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.18em] text-faint">{g.day}</h3>
            <ul className="space-y-1">
              {g.items.map((v, i) => {
                const isCurrent = g === groups[0] && i === 0;
                const selected = previewId === v.id || (isCurrent && !previewId);
                const { text, Icon } = describeVersion(v);
                return (
                  <li key={v.id}>
                    <button
                      onClick={() => open(v, isCurrent)}
                      className={clsx(
                        "focus-ring w-full rounded-xl border px-3 py-2.5 text-left transition",
                        selected ? "border-violet-400/40 bg-violet-500/10" : "border-transparent hover:bg-overlay/[0.04]",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-strong">{timeFmt.format(new Date(v.updatedAt))}</span>
                        {isCurrent && (
                          <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-emerald-200">
                            Current
                          </span>
                        )}
                        {loadingId === v.id && <Loader2 className="ml-auto size-3.5 animate-spin text-muted" />}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                        {Icon && <Icon className="size-3.5 shrink-0 text-cyan-300" />}
                        <span className="truncate">{text}</span>
                      </div>
                      {v.author && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                          <Avatar name={v.author.name} color={v.author.color} size="sm" className="!size-4 text-[7px] ring-0" />
                          {v.author.name}
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export function PanelHeader({
  icon: Icon,
  title,
  onClose,
  children,
}: {
  icon: typeof History;
  title: string;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 px-4 pb-2 pt-4">
      <Icon className="size-4 text-violet-300" />
      <h2 className="text-sm font-semibold text-strong">{title}</h2>
      <div className="ml-auto flex items-center gap-1">
        {children}
        <button onClick={onClose} aria-label="Close panel" className="focus-ring grid size-7 place-items-center rounded-md text-muted hover:bg-overlay/5 hover:text-fg">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
