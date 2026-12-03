"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/ui";
import type { User } from "@/db/schema";
import { api } from "@/lib/api";

export function SignInPicker({ users }: { users: User[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(userId: string) {
    setPending(userId);
    setError(null);
    try {
      await api("/api/session", { method: "POST", json: { userId } });
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setPending(null);
    }
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {users.map((u) => (
          <button
            key={u.id}
            onClick={() => signIn(u.id)}
            disabled={pending !== null}
            className="glass card-glow focus-ring group flex flex-col items-center rounded-2xl p-6 text-center disabled:opacity-60"
          >
            <Avatar name={u.name} color={u.color} size="lg" />
            <span className="mt-4 font-medium text-strong">{u.name}</span>
            <span className="text-sm text-muted">{u.title}</span>
            <span className="mt-1 font-mono text-[11px] text-faint">{u.email}</span>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm text-violet-200 transition group-hover:gap-2.5 group-hover:text-cyan-200">
              {pending === u.id ? <Loader2 className="size-4 animate-spin" /> : null}
              Continue as {u.name.split(" ")[0]}
              {pending !== u.id && <ArrowRight className="size-4" />}
            </span>
          </button>
        ))}
      </div>
      {error && <p className="mt-4 text-center text-sm text-danger">{error}</p>}
    </>
  );
}
