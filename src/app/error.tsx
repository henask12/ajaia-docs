"use client";

import { RotateCcw } from "lucide-react";
import { Kicker, Logo } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <Logo />
      <Kicker className="mt-10">Something went wrong</Kicker>
      <h1 className="mt-3 text-3xl font-semibold text-strong">We couldn&apos;t load this page</h1>
      <p className="mt-3 max-w-md text-muted">This is usually temporary. Try again in a moment.</p>
      <button onClick={reset} className="btn-primary focus-ring mt-8 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white">
        <RotateCcw className="size-4" /> Try again
      </button>
    </main>
  );
}
