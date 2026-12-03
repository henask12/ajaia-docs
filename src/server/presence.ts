import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { comments, documentPresence, users } from "@/db/schema";
import { requireAccess } from "./documents";

/** Someone counts as "here" if their tab checked in within this window. */
export const PRESENCE_WINDOW_SECONDS = 15;

export type Viewer = { id: string; name: string; color: string; editing: boolean };

export type Heartbeat = {
  viewers: Viewer[];
  /** Lets the client poll cheaply: it only refetches the document when this moves. */
  version: number;
  updatedBy: { id: string; name: string } | null;
  /** Changes whenever a comment is added, resolved or deleted. */
  commentsStamp: string;
};

/**
 * Record that `userId` has the document open, and report who else does.
 * One request per tab every few seconds doubles as the change-detection poll.
 */
export async function heartbeat(db: Db, userId: string, docId: string, editing: boolean): Promise<Heartbeat> {
  const { doc, updater } = await requireAccess(db, userId, docId, "read");

  await db
    .insert(documentPresence)
    .values({ documentId: docId, userId, editing, lastSeen: new Date() })
    .onConflictDoUpdate({
      target: [documentPresence.documentId, documentPresence.userId],
      set: { editing, lastSeen: new Date() },
    });

  const cutoff = sql`now() - make_interval(secs => ${PRESENCE_WINDOW_SECONDS})`;
  const viewers = await db
    .select({ id: users.id, name: users.name, color: users.color, editing: documentPresence.editing })
    .from(documentPresence)
    .innerJoin(users, eq(users.id, documentPresence.userId))
    .where(and(eq(documentPresence.documentId, docId), ne(documentPresence.userId, userId), gt(documentPresence.lastSeen, cutoff)))
    .orderBy(users.name);

  // Housekeeping: drop rows for tabs that went away long ago.
  await db
    .delete(documentPresence)
    .where(and(eq(documentPresence.documentId, docId), lt(documentPresence.lastSeen, sql`now() - interval '1 hour'`)));

  const [stamp] = await db
    .select({
      count: sql<number>`count(*)::int`,
      latest: sql<string | null>`max(${comments.updatedAt})::text`,
    })
    .from(comments)
    .where(eq(comments.documentId, docId));

  return {
    viewers,
    version: doc.version,
    updatedBy: updater?.id ? { id: updater.id, name: updater.name! } : null,
    commentsStamp: `${stamp?.count ?? 0}:${stamp?.latest ?? ""}`,
  };
}

/** Called when a tab closes so others see you leave right away instead of after the timeout. */
export async function leave(db: Db, userId: string, docId: string) {
  await db
    .delete(documentPresence)
    .where(and(eq(documentPresence.documentId, docId), eq(documentPresence.userId, userId)));
}
