"use client";

import { ChevronDown, LogOut, Repeat2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { User } from "@/db/schema";
import { api } from "@/lib/api";
import { ThemeToggle } from "./theme-toggle";
import { Avatar, Logo } from "./ui";

export function TopBar({ user, children }: { user: User; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-5">
        <Link href="/" className="focus-ring rounded-lg">
          <Logo />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
        <ThemeToggle />
        <UserMenu user={user} />
      </div>
    </header>
  );
}

function UserMenu({ user }: { user: User }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    await api("/api/session", { method: "DELETE" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="focus-ring flex items-center gap-2 rounded-full border border-line bg-overlay/[0.03] py-1 pl-1 pr-3 transition hover:border-line-strong"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar name={user.name} color={user.color} size="sm" />
        <span className="hidden text-sm sm:inline">{user.name.split(" ")[0]}</span>
        <ChevronDown className="size-3.5 text-muted" />
      </button>
      {open && (
        <div role="menu" className="glass surface-solid rise absolute right-0 z-50 mt-2 w-64 rounded-xl p-1.5 shadow-2xl shadow-black/60">
          <div className="px-3 py-2.5">
            <p className="text-sm font-medium text-strong">{user.name}</p>
            <p className="font-mono text-[11px] text-muted">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-fg hover:bg-overlay/5">
            <Repeat2 className="size-4 text-cyan-300" /> Switch account
          </button>
          <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-fg hover:bg-overlay/5">
            <LogOut className="size-4 text-muted" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
