import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { comments, users } from "@/db/schema";
import { can } from "./access";
import { requireAccess } from "./documents";
import { badRequest, forbidden, notFound } from "./errors";

export type CommentEntry = {
  id: string;
  parentId: string | null;
  quote: string;
  occurrence: number;
  prefix: string;
  suffix: string;
  body: string;
  resolved: boolean;
  author: { id: string; name: string; color: string };
  createdAt: string;
  updatedAt: string;
};

export type CommentThread = CommentEntry & { replies: CommentEntry[] };

function toEntry(r: { c: typeof comments.$inferSelect; author: { id: string; name: string; color: string } }): CommentEntry {
  return {
    id: r.c.id,
    parentId: r.c.parentId,
    quote: r.c.quote,
    occurrence: r.c.occurrence,
    prefix: r.c.prefix,
    suffix: r.c.suffix,
    body: r.c.body,
    resolved: r.c.resolved,
    author: r.author,
    createdAt: new Date(r.c.createdAt).toISOString(),
    updatedAt: new Date(r.c.updatedAt).toISOString(),
  };
}

/** Threads in document order of creation, each with its replies. */
export async function listComments(db: Db, userId: string, docId: string): Promise<CommentThread[]> {
  await requireAccess(db, userId, docId, "read");
  const rows = await db
    .select({ c: comments, author: { id: users.id, name: users.name, color: users.color } })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(eq(comments.documentId, docId))
    .orderBy(asc(comments.createdAt));

  const threads = new Map<string, CommentThread>();
  for (const r of rows) if (!r.c.parentId) threads.set(r.c.id, { ...toEntry(r), replies: [] });
  for (const r of rows) if (r.c.parentId) threads.get(r.c.parentId)?.replies.push(toEntry(r));
  return [...threads.values()];
}

export async function addComment(
  db: Db,
  userId: string,
  docId: string,
  input: { body: string; quote?: string; occurrence?: number; prefix?: string; suffix?: string; parentId?: string },
): Promise<CommentEntry> {
  await requireAccess(db, userId, docId, "comment");
  const body = input.body.trim();
  if (!body) throw badRequest("Comment can't be empty");

  if (input.parentId) {
    const [parent] = await db
      .select()
      .from(comments)
      .where(and(eq(comments.id, input.parentId), eq(comments.documentId, docId)))
      .limit(1);
    if (!parent) throw notFound("Comment");
    if (parent.parentId) throw badRequest("Replies can't be nested");
  } else if (!input.quote?.trim()) {
    throw badRequest("Select some text to comment on");
  }

  const id = crypto.randomUUID();
  await db.insert(comments).values({
    id,
    documentId: docId,
    authorId: userId,
    parentId: input.parentId ?? null,
    quote: input.parentId ? "" : input.quote!.trim(),
    occurrence: input.parentId ? 0 : Math.max(0, input.occurrence ?? 0),
    prefix: input.parentId ? "" : (input.prefix ?? ""),
    suffix: input.parentId ? "" : (input.suffix ?? ""),
    body,
  });
  // A reply re-opens a resolved thread, as in Google Docs.
  if (input.parentId) {
    await db.update(comments).set({ resolved: false, updatedAt: new Date() }).where(eq(comments.id, input.parentId));
  }
  const [row] = await db
    .select({ c: comments, author: { id: users.id, name: users.name, color: users.color } })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(eq(comments.id, id));
  return toEntry(row);
}

async function loadThreadRoot(db: Db, docId: string, commentId: string) {
  const [c] = await db
    .select()
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.documentId, docId)))
    .limit(1);
  if (!c) throw notFound("Comment");
  return c;
}

/** The comment's author, the owner, or an editor may resolve or re-open a thread. */
export async function setResolved(db: Db, userId: string, docId: string, commentId: string, resolved: boolean) {
  const { access } = await requireAccess(db, userId, docId, "comment");
  const c = await loadThreadRoot(db, docId, commentId);
  if (c.parentId) throw badRequest("Only a thread can be resolved, not a reply");
  if (c.authorId !== userId && !can(access, "edit")) {
    throw forbidden("Only the comment's author or someone who can edit can resolve it");
  }
  await db.update(comments).set({ resolved, updatedAt: new Date() }).where(eq(comments.id, commentId));
}

/** Authors can delete their own comments; the owner can delete any. Deleting a thread removes its replies. */
export async function deleteComment(db: Db, userId: string, docId: string, commentId: string) {
  const { access } = await requireAccess(db, userId, docId, "comment");
  const c = await loadThreadRoot(db, docId, commentId);
  if (c.authorId !== userId && access !== "owner") throw forbidden("You can only delete your own comments");
  await db.delete(comments).where(eq(comments.id, commentId));
}
