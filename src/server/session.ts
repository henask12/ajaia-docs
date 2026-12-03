import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { users, type User } from "@/db/schema";
import { unauthorized } from "./errors";

/**
 * Mocked auth: the session cookie simply holds a seeded user id.
 * Good enough to demonstrate ownership + sharing; NOT real authentication.
 */
export const SESSION_COOKIE = "ajaia_uid";

export async function getCurrentUser(): Promise<User | null> {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user ?? null;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  return user;
}
