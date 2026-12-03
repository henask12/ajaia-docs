"use client";

import { Pencil } from "lucide-react";
import { Avatar } from "@/components/ui";
import type { Viewer } from "@/server/presence";

const MAX_SHOWN = 3;

/** Live "who else is here" stack, like the avatars at the top of a Google Doc. */
export function PresenceAvatars({ viewers }: { viewers: Viewer[] }) {
  if (viewers.length === 0) return null;
  const shown = viewers.slice(0, MAX_SHOWN);
  const extra = viewers.length - shown.length;
  const summary = viewers.map((v) => `${v.name} is ${v.editing ? "editing" : "viewing"}`).join(", ");

  return (
    <div className="flex items-center" aria-label={summary} title={summary} role="status">
      <span className="mr-2 hidden items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-emerald-300/90 lg:flex">
        <span className="pulse-dot size-1.5 rounded-full bg-emerald-400" /> Live
      </span>
      <div className="flex -space-x-2">
        {shown.map((v) => (
          <span key={v.id} className="relative">
            <Avatar name={v.name} color={v.color} size="sm" className="!ring-ink-950" />
            {v.editing ? (
              <span className="absolute -bottom-1 -right-1 grid size-3.5 place-items-center rounded-full bg-cyan-400 text-[#05060a] ring-2 ring-ink-950">
                <Pencil className="size-2" strokeWidth={3} />
              </span>
            ) : (
              <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-ink-950" />
            )}
          </span>
        ))}
        {extra > 0 && (
          <span className="grid size-6 place-items-center rounded-full bg-overlay/10 text-[10px] font-semibold text-fg ring-2 ring-ink-950">
            +{extra}
          </span>
        )}
      </div>
    </div>
  );
}
