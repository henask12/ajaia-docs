import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { badRequest } from "@/server/errors";
import { handle, parseJson } from "@/server/http";
import { SESSION_COOKIE } from "@/server/session";

const signInSchema = z.object({ userId: z.string().min(1) });

/** Mock sign-in: pick one of the seeded users. */
export const POST = handle(async (req: Request) => {
  const { userId } = await parseJson(req, signInSchema);
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw badRequest("Unknown user");
  (await cookies()).set(SESSION_COOKIE, user.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return NextResponse.json({ user });
});

export const DELETE = handle(async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
});
