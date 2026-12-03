import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { Kicker, Logo } from "@/components/ui";
import { getCurrentUser } from "@/server/session";
import { SignInPicker } from "./sign-in-picker";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const db = await getDb();
  const all = await db.select().from(users).orderBy(users.name);

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="rise w-full max-w-3xl text-center">
        <Logo className="justify-center" />
        <h1 className="mt-10 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
          Write together, <span className="gradient-text">move faster.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-muted">
          A lightweight shared-document workspace. Pick a demo account to sign in — switch accounts any time to
          see sharing from the other side.
        </p>
      </div>

      <div className="rise mt-12 w-full max-w-3xl" style={{ animationDelay: "120ms" }}>
        <Kicker className="mb-4 text-center">Demo accounts</Kicker>
        <SignInPicker users={all} />
        <p className="mt-6 text-center font-mono text-[11px] text-faint">
          Mocked authentication · no password needed · data is shared across all reviewers
        </p>
      </div>
    </main>
  );
}
