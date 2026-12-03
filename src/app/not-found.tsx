import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Kicker, Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <Logo />
      <Kicker className="mt-10">Error 404</Kicker>
      <h1 className="mt-3 text-3xl font-semibold text-strong">This document isn&apos;t available</h1>
      <p className="mt-3 max-w-md text-muted">
        It may have been deleted, or it hasn&apos;t been shared with the account you&apos;re signed in as.
      </p>
      <Link href="/" className="btn-primary focus-ring mt-8 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white">
        <ArrowLeft className="size-4" /> Back to workspace
      </Link>
    </main>
  );
}
