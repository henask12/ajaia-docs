"use client";

import clsx from "clsx";
import { FilePlus2, FileText, Loader2, Search, Sparkles, Upload, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { AccessBadge, Avatar, Kicker } from "@/components/ui";
import type { User } from "@/db/schema";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/time";
import type { DocDetail, DocSummary } from "@/server/documents";

type Tab = "all" | "owned" | "shared";
const ACCEPT = ".txt,.md,.markdown,.docx";
const MAX_BYTES = 2 * 1024 * 1024;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function Dashboard({ user, owned, shared }: { user: User; owned: DocSummary[]; shared: DocSummary[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(() => {
    const pool = tab === "owned" ? owned : tab === "shared" ? shared : [...owned, ...shared];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? pool.filter((d) => d.title.toLowerCase().includes(q) || d.excerpt.toLowerCase().includes(q))
      : pool;
    return [...filtered].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tab, query, owned, shared]);

  async function createDoc() {
    setCreating(true);
    setError(null);
    try {
      const { document } = await api<{ document: DocDetail }>("/api/documents", { method: "POST", json: {} });
      router.push(`/docs/${document.id}`);
    } catch (e) {
      setError((e as Error).message);
      setCreating(false);
    }
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "all", label: "All", count: owned.length + shared.length },
    { id: "owned", label: "Owned by me", count: owned.length },
    { id: "shared", label: "Shared with me", count: shared.length },
  ];

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-5 pb-24 pt-10">
      <section className="rise flex flex-wrap items-end justify-between gap-6">
        <div>
          <Kicker>Workspace</Kicker>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-strong sm:text-4xl">
            {greeting()}, <span className="gradient-text">{user.name.split(" ")[0]}</span>
          </h1>
          <p className="mt-2 text-muted">
            {owned.length} owned · {shared.length} shared with you
          </p>
        </div>
      </section>

      <section className="rise mt-8 grid gap-4 md:grid-cols-[1fr_1.4fr]" style={{ animationDelay: "60ms" }}>
        <button
          onClick={createDoc}
          disabled={creating}
          className="btn-primary focus-ring group flex items-center gap-4 rounded-2xl px-6 py-5 text-left text-white disabled:opacity-70"
        >
          <span className="grid size-12 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25">
            {creating ? <Loader2 className="size-6 animate-spin" /> : <FilePlus2 className="size-6" />}
          </span>
          <span>
            <span className="block text-lg font-semibold">New document</span>
            <span className="block text-sm text-white/75">Start from a blank page</span>
          </span>
          <Sparkles className="ml-auto size-5 opacity-60 transition group-hover:rotate-12 group-hover:opacity-100" />
        </button>
        <ImportDropzone onError={setError} />
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div role="tablist" className="glass flex max-w-full overflow-x-auto whitespace-nowrap rounded-xl p-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={clsx(
                  "focus-ring flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm transition",
                  tab === t.id ? "bg-overlay/10 text-strong shadow-inner" : "text-muted hover:text-fg",
                )}
              >
                {t.label}
                <span className="rounded-md bg-overlay/5 px-1.5 font-mono text-[10.5px] text-muted">{t.count}</span>
              </button>
            ))}
          </div>
          <label className="glass flex w-full items-center gap-2 rounded-xl px-3 py-2 sm:w-72">
            <Search className="size-4 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search documents"
              className="w-full bg-transparent text-sm outline-none placeholder:text-faint"
            />
          </label>
        </div>

        {visible.length === 0 ? (
          <EmptyState tab={tab} searching={query.trim().length > 0} />
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((d, i) => (
              <DocCard key={d.id} doc={d} index={i} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function DocCard({ doc, index }: { doc: DocSummary; index: number }) {
  const isOwner = doc.access === "owner";
  return (
    <Link
      href={`/docs/${doc.id}`}
      className="glass card-glow focus-ring rise group relative flex h-48 flex-col overflow-hidden rounded-2xl p-5"
      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
    >
      <div
        className={clsx(
          "absolute inset-x-0 top-0 h-px bg-gradient-to-r",
          isOwner ? "from-transparent via-violet-400/70 to-transparent" : "from-transparent via-cyan-400/70 to-transparent",
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <span
          className={clsx(
            "grid size-9 shrink-0 place-items-center rounded-lg ring-1",
            isOwner ? "bg-violet-500/10 text-violet-300 ring-violet-400/20" : "bg-cyan-500/10 text-cyan-300 ring-cyan-400/20",
          )}
        >
          <FileText className="size-4.5" />
        </span>
        <AccessBadge access={doc.access} />
      </div>
      <h3 className="mt-4 line-clamp-1 font-medium text-strong group-hover:text-violet-100">{doc.title}</h3>
      <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">
        {doc.excerpt || <span className="italic text-faint">Empty document</span>}
      </p>
      <div className="mt-auto flex items-center justify-between pt-3 text-xs text-faint">
        <span className="flex items-center gap-2">
          {!isOwner && (
            <>
              <Avatar name={doc.owner.name} color={doc.owner.color} size="sm" />
              <span className="text-muted">{doc.owner.name.split(" ")[0]}</span>
              <span>·</span>
            </>
          )}
          <span className="font-mono">{timeAgo(doc.updatedAt)}</span>
        </span>
        {isOwner && doc.sharedWith > 0 && (
          <span className="flex items-center gap-1 font-mono text-cyan-300/80">
            <Users className="size-3.5" /> {doc.sharedWith}
          </span>
        )}
      </div>
    </Link>
  );
}

function EmptyState({ tab, searching }: { tab: Tab; searching: boolean }) {
  const message = searching
    ? "No documents match your search."
    : tab === "shared"
      ? "Nothing has been shared with you yet. Switch accounts and share a doc to see it land here."
      : "No documents yet. Create one or import a file to get started.";
  return (
    <div className="mt-6 grid place-items-center rounded-2xl border border-dashed border-line-strong px-6 py-16 text-center">
      <div className="grid size-12 place-items-center rounded-xl bg-overlay/5 text-faint">
        <FileText className="size-5" />
      </div>
      <p className="mt-4 max-w-sm text-sm text-muted">{message}</p>
    </div>
  );
}

function ImportDropzone({ onError }: { onError: (msg: string | null) => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);

  async function upload(file: File) {
    onError(null);
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!ACCEPT.split(",").includes(ext)) return onError("Only .txt, .md and .docx files are supported.");
    if (file.size > MAX_BYTES) return onError("File is larger than 2 MB.");

    setUploading(file.name);
    try {
      const body = new FormData();
      body.append("file", file);
      const { document } = await api<{ document: DocDetail }>("/api/import", { method: "POST", body });
      router.push(`/docs/${document.id}`);
    } catch (e) {
      onError((e as Error).message);
      setUploading(null);
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) upload(file);
      }}
      onClick={() => !uploading && input.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
      role="button"
      tabIndex={0}
      aria-label="Import a .txt, .md or .docx file"
      className={clsx(
        "focus-ring flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed px-6 py-5 transition",
        dragging ? "border-cyan-300/70 bg-cyan-400/10" : "border-line-strong bg-overlay/[0.02] hover:border-cyan-300/40 hover:bg-overlay/[0.04]",
      )}
    >
      <span className="grid size-12 place-items-center rounded-xl bg-cyan-400/10 text-cyan-300 ring-1 ring-cyan-400/20">
        {uploading ? <Loader2 className="size-6 animate-spin" /> : <Upload className="size-6" />}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium text-strong">
          {uploading ? `Importing ${uploading}…` : "Import a file as a new document"}
        </span>
        <span className="block text-sm text-muted">
          Drop or click · <span className="font-mono text-[12px] text-cyan-200/80">.txt .md .docx</span> · max 2 MB
        </span>
      </span>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
    </div>
  );
}
