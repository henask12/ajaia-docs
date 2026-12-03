import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { handle } from "@/server/http";
import { requireUser } from "@/server/session";

/** Directory of (seeded) users — powers the share dialog suggestions. */
export const GET = handle(async () => {
  await requireUser();
  const db = await getDb();
  const all = await db.select().from(users).orderBy(users.name);
  return NextResponse.json({ users: all });
});
