"use client";

import clsx from "clsx";
import { Download, FileCode2, History, Loader2, MoreHorizontal, Printer, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/** The "⋯" menu: export (everyone), version history (small screens), delete (owner). */
export function DocMenu({
  docId,
  isOwner,
  beforeExport,
  onHistory,
}: {
  docId: string;
  isOwner: boolean;
  /** Flush unsaved edits first, so exports include the last keystrokes. */
  beforeExport: () => Promise<void>;
  onHistory: () => void;
}) {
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

  async function download(format: "md" | "html") {
    await beforeExport();
    const a = document.createElement("a");
    a.href = `/api/documents/${docId}/export?format=${format}`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setOpen(false);
  }

  async function print() {
    setOpen(false);
    await beforeExport();
    window.print(); // print stylesheet in globals.css renders just the document
  }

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

  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-fg transition hover:bg-overlay/5";

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        className="focus-ring grid size-9 place-items-center rounded-lg text-muted transition hover:bg-overlay/5 hover:text-fg"
      >
        <MoreHorizontal className="size-4.5" />
      </button>
      {open && (
        <div role="menu" className="glass surface-solid rise absolute right-0 z-50 mt-2 w-64 rounded-xl p-1.5 shadow-2xl shadow-black/60">
          <p className="px-3 pb-1 pt-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Export</p>
          <button role="menuitem" className={item} onClick={() => download("md")}>
            <Download className="size-4 text-cyan-300" /> Markdown (.md)
          </button>
          <button role="menuitem" className={item} onClick={() => download("html")}>
            <FileCode2 className="size-4 text-cyan-300" /> Web page (.html)
          </button>
          <button role="menuitem" className={item} onClick={print}>
            <Printer className="size-4 text-cyan-300" /> Print / Save as PDF
          </button>
          <div className="my-1 h-px bg-line sm:hidden" />
          <button
            role="menuitem"
            className={clsx(item, "sm:hidden")}
            onClick={() => {
              setOpen(false);
              onHistory();
            }}
          >
            <History className="size-4 text-violet-300" /> Version history
          </button>
          {isOwner && (
            <>
              <div className="my-1 h-px bg-line" />
              <button
                role="menuitem"
                onClick={() => (confirming ? remove() : setConfirming(true))}
                disabled={busy}
                className={clsx(
                  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition",
                  confirming ? "bg-rose-500/15 text-rose-200" : "text-rose-300 hover:bg-rose-500/10",
                )}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                {confirming ? "Click again to delete forever" : "Delete document"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
