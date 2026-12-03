"use client";

import { Loader2, Send, Share2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Avatar, Kicker } from "@/components/ui";
import type { ShareRole, User } from "@/db/schema";
import { api } from "@/lib/api";
import type { ShareEntry } from "@/server/documents";

type Owner = { id: string; name: string; email: string; color: string };

export function ShareDialog({ docId, owner, onClose }: { docId: string; owner: Owner; onClose: () => void }) {
  const router = useRouter();
  const [shares, setShares] = useState<ShareEntry[] | null>(null);
  const [directory, setDirectory] = useState<User[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<{ shares: ShareEntry[] }>(`/api/documents/${docId}/shares`),
      api<{ users: User[] }>("/api/users"),
    ])
      .then(([s, u]) => {
        setShares(s.shares);
        setDirectory(u.users);
      })
      .catch((e) => setError((e as Error).message));
  }, [docId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // People you could still invite (not the owner, not already shared).
  const suggestions = useMemo(() => {
    const taken = new Set([owner.id, ...(shares ?? []).map((s) => s.userId)]);
    return directory.filter((u) => !taken.has(u.id));
  }, [directory, shares, owner.id]);

  async function invite(targetEmail = email, targetRole = role) {
    setError(null);
    setNotice(null);
    if (!targetEmail.trim()) return setError("Enter an email address");
    setBusy(true);
    try {
      const { share } = await api<{ share: ShareEntry }>(`/api/documents/${docId}/shares`, {
        method: "POST",
        json: { email: targetEmail, role: targetRole },
      });
      setShares((prev) => [...(prev ?? []).filter((s) => s.userId !== share.userId), share].sort((a, b) => a.name.localeCompare(b.name)));
      setEmail("");
      setNotice(`${share.name} can now ${share.role === "editor" ? "edit" : "view"} this document`);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(entry: ShareEntry) {
    setError(null);
    setNotice(null);
    const before = shares;
    setShares((prev) => (prev ?? []).filter((s) => s.userId !== entry.userId));
    try {
      await api(`/api/documents/${docId}/shares/${entry.userId}`, { method: "DELETE" });
      setNotice(`Removed ${entry.name}'s access`);
    } catch (e) {
      setShares(before);
      setError((e as Error).message);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center scrim p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="glass surface-solid rise w-full max-w-lg rounded-2xl p-6 shadow-[0_40px_120px_-30px_rgba(139,92,246,0.6)]"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-violet-500/30 to-cyan-500/20 text-violet-100 ring-1 ring-violet-400/30">
              <Share2 className="size-5" />
            </span>
            <div>
              <h2 id="share-title" className="font-semibold text-strong">
                Share document
              </h2>
              <p className="text-sm text-muted">Invite teammates by email</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="focus-ring grid size-8 place-items-center rounded-lg text-muted hover:bg-overlay/5 hover:text-fg">
            <X className="size-4" />
          </button>
        </div>

        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void invite();
          }}
        >
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@ajaia.dev"
            list="share-directory"
            autoFocus
            aria-label="Email address"
            className="focus-ring min-w-0 flex-1 rounded-xl border border-line bg-overlay/[0.03] px-3.5 py-2.5 text-sm outline-none placeholder:text-faint focus:border-violet-400/50"
          />
          <datalist id="share-directory">
            {suggestions.map((u) => (
              <option key={u.id} value={u.email}>
                {u.name}
              </option>
            ))}
          </datalist>
          <RoleSelect value={role} onChange={setRole} />
          <button type="submit" disabled={busy} className="btn-primary focus-ring flex items-center gap-1.5 rounded-xl px-4 text-sm font-medium text-white disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Invite
          </button>
        </form>

        {suggestions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-faint">Quick add</span>
            {suggestions.map((u) => (
              <button
                key={u.id}
                onClick={() => invite(u.email, role)}
                disabled={busy}
                className="focus-ring flex items-center gap-1.5 rounded-full border border-line bg-overlay/[0.03] py-0.5 pl-0.5 pr-2.5 text-xs text-fg transition hover:border-violet-400/40"
              >
                <Avatar name={u.name} color={u.color} size="sm" className="ring-0" />
                {u.name.split(" ")[0]}
              </button>
            ))}
          </div>
        )}

        {error && <p role="alert" className="mt-4 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
        {notice && <p aria-live="polite" className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{notice}</p>}

        <Kicker className="mb-2 mt-6">People with access</Kicker>
        <ul className="divide-y divide-line rounded-xl border border-line">
          <PersonRow name={owner.name} email={owner.email} color={owner.color}>
            <span className="font-mono text-[11px] uppercase tracking-wider text-violet-200">Owner</span>
          </PersonRow>
          {shares === null ? (
            <li className="flex items-center gap-2 px-4 py-3 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </li>
          ) : (
            shares.map((s) => (
              <PersonRow key={s.userId} name={s.name} email={s.email} color={s.color}>
                <RoleSelect value={s.role} onChange={(r) => invite(s.email, r)} compact />
                <button onClick={() => revoke(s)} aria-label={`Remove ${s.name}`} className="focus-ring grid size-7 place-items-center rounded-md text-faint hover:bg-rose-500/10 hover:text-rose-300">
                  <X className="size-3.5" />
                </button>
              </PersonRow>
            ))
          )}
        </ul>
        <p className="mt-4 text-xs text-faint">
          Editors can change content. Viewers can read only. Only the owner can share or delete.
        </p>
      </div>
    </div>
  );
}

function PersonRow({ name, email, color, children }: { name: string; email: string; color: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Avatar name={name} color={color} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-strong">{name}</p>
        <p className="truncate font-mono text-[11px] text-faint">{email}</p>
      </div>
      <div className="flex items-center gap-1">{children}</div>
    </li>
  );
}

function RoleSelect({ value, onChange, compact }: { value: ShareRole; onChange: (r: ShareRole) => void; compact?: boolean }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as ShareRole)}
      aria-label="Access level"
      className={
        compact
          ? "focus-ring rounded-md bg-transparent px-1.5 py-1 text-xs text-muted outline-none hover:bg-overlay/5"
          : "focus-ring rounded-xl border border-line bg-ink-850 px-2.5 text-sm text-fg outline-none"
      }
    >
      <option value="editor">Can edit</option>
      <option value="viewer">Can view</option>
    </select>
  );
}
