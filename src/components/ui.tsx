import clsx from "clsx";
import { Eye, Crown, PenLine } from "lucide-react";
import type { Access } from "@/server/access";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2.5 font-semibold tracking-tight", className)}>
      <span className="relative grid size-8 place-items-center rounded-lg bg-gradient-to-br from-violet-500 via-indigo-500 to-cyan-400 shadow-[0_0_24px_-4px_rgba(139,92,246,0.8)]">
        <svg viewBox="0 0 24 24" className="size-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 20 12 4l8 16" />
          <path d="M7.5 13h9" />
        </svg>
      </span>
      <span className="text-[15px]">
        Ajaia <span className="gradient-text">Docs</span>
      </span>
    </span>
  );
}

export function Avatar({
  name,
  color,
  size = "md",
  className,
}: {
  name: string;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      title={name}
      className={clsx(
        "inline-grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-ink-950",
        size === "sm" && "size-6 text-[10px]",
        size === "md" && "size-8 text-xs",
        size === "lg" && "size-12 text-base",
        className,
      )}
      style={{ background: `linear-gradient(135deg, ${color}, ${color}99)`, boxShadow: `0 0 18px -6px ${color}` }}
    >
      {initials}
    </span>
  );
}

const ACCESS_STYLE: Record<Access, { label: string; cls: string; Icon: typeof Eye }> = {
  owner: { label: "Owner", cls: "text-violet-200 border-violet-400/30 bg-violet-500/10", Icon: Crown },
  editor: { label: "Can edit", cls: "text-cyan-200 border-cyan-400/30 bg-cyan-500/10", Icon: PenLine },
  viewer: { label: "View only", cls: "text-amber-200 border-amber-400/30 bg-amber-500/10", Icon: Eye },
};

export function AccessBadge({ access, className }: { access: Access; className?: string }) {
  const { label, cls, Icon } = ACCESS_STYLE[access];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-wider",
        cls,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {label}
    </span>
  );
}

export function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={clsx("font-mono text-[11px] uppercase tracking-[0.2em] text-muted", className)}>{children}</p>
  );
}
