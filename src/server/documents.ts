import { and, desc, eq, sql } from "drizzle-orm";
import { alias, type PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { Db } from "@/db";
import { documents, documentShares, users, type ShareRole } from "@/db/schema";
import { can, resolveAccess, type Access, type Action } from "./access";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { sanitizeDocHtml } from "./sanitize";

export type DocSummary = {
  id: string;
  title: string;
  updatedAt: string;
  excerpt: string;
  owner: { id: string; name: string; color: string };
  access: Access;
  sharedWith: number;
};

export type DocDetail = {
  id: string;
  title: string;
  content: string;
  version: number;
  updatedAt: string;
  createdAt: string;
  owner: { id: string; name: string; email: string; color: string };
  updatedBy: { id: string; name: string } | null;
  access: Access;
};

export type SaveResult = { updatedAt: string; version: number };

export type ShareEntry = {
  userId: string;
  name: string;
  email: string;
  color: string;
  role: ShareRole;
};

const EXCERPT_LEN = 140;
const updater = alias(users, "updater");

function excerptOf(html: string) {
  const text = html
    .replace(/<\/(p|h[1-6]|li|blockquote|pre)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > EXCERPT_LEN ? `${text.slice(0, EXCERPT_LEN)}…` : text;
}

/** Load a document and the caller's access level, or throw 404. */
async function loadWithAccess(db: Db, userId: string, docId: string) {
  const rows = await db
    .select({
      doc: documents,
      owner: { id: users.id, name: users.name, email: users.email, color: users.color },
      updater: { id: updater.id, name: updater.name },
      shareRole: documentShares.role,
    })
    .from(documents)
    .innerJoin(users, eq(users.id, documents.ownerId))
    .leftJoin(updater, eq(updater.id, documents.updatedBy))
    .leftJoin(
      documentShares,
      and(eq(documentShares.documentId, documents.id), eq(documentShares.userId, userId)),
    )
    .where(eq(documents.id, docId))
    .limit(1);

  const row = rows[0];
  const access = row ? resolveAccess(row.doc.ownerId, userId, row.shareRole) : null;
  // Documents you can't see are reported as missing, not forbidden, so ids don't leak.
  if (!row || access === null) throw notFound();
  return { ...row, access };
}

async function requireAccess(db: Db, userId: string, docId: string, action: Action) {
  const loaded = await loadWithAccess(db, userId, docId);
  if (!can(loaded.access, action)) {
    throw forbidden(
      action === "edit"
        ? "You have view-only access to this document"
        : "Only the owner can do that",
    );
  }
  return loaded;
}

export async function listDocuments(
  db: Db,
  userId: string,
): Promise<{ owned: DocSummary[]; shared: DocSummary[] }> {
  const shareCount = sql<number>`(select count(*)::int from ${documentShares} where ${documentShares.documentId} = ${documents.id})`;

  const owned = await db
    .select({ doc: documents, owner: users, sharedWith: shareCount })
    .from(documents)
    .innerJoin(users, eq(users.id, documents.ownerId))
    .where(eq(documents.ownerId, userId))
    .orderBy(desc(documents.updatedAt));

  const shared = await db
    .select({ doc: documents, owner: users, role: documentShares.role, sharedWith: shareCount })
    .from(documentShares)
    .innerJoin(documents, eq(documents.id, documentShares.documentId))
    .innerJoin(users, eq(users.id, documents.ownerId))
    .where(eq(documentShares.userId, userId))
    .orderBy(desc(documents.updatedAt));

  const toSummary = (
    r: { doc: typeof documents.$inferSelect; owner: typeof users.$inferSelect; sharedWith: number },
    access: Access,
  ): DocSummary => ({
    id: r.doc.id,
    title: r.doc.title,
    updatedAt: new Date(r.doc.updatedAt).toISOString(),
    excerpt: excerptOf(r.doc.content),
    owner: { id: r.owner.id, name: r.owner.name, color: r.owner.color },
    access,
    sharedWith: Number(r.sharedWith),
  });

  return {
    owned: owned.map((r) => toSummary(r, "owner")),
    shared: shared.map((r) => toSummary(r, r.role)),
  };
}

export async function getDocument(db: Db, userId: string, docId: string): Promise<DocDetail> {
  const { doc, owner, updater: by, access } = await loadWithAccess(db, userId, docId);
  return {
    id: doc.id,
    title: doc.title,
    content: doc.content,
    version: doc.version,
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
    owner,
    updatedBy: by?.id ? { id: by.id, name: by.name } : null,
    access,
  };
}

export async function createDocument(
  db: Db,
  userId: string,
  input: { title?: string; content?: string },
): Promise<DocDetail> {
  const id = crypto.randomUUID();
  await db.insert(documents).values({
    id,
    ownerId: userId,
    title: input.title?.trim() || "Untitled document",
    content: sanitizeDocHtml(input.content ?? ""),
  });
  return getDocument(db, userId, id);
}

export async function updateDocument(
  db: Db,
  userId: string,
  docId: string,
  input: { title?: string; content?: string; baseVersion?: number },
): Promise<SaveResult> {
  await requireAccess(db, userId, docId, "edit");
  const patch: PgUpdateSetSource<typeof documents> = {
    updatedAt: new Date(),
    updatedBy: userId,
    version: sql`${documents.version} + 1`,
  };
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.content !== undefined) patch.content = sanitizeDocHtml(input.content);

  // Optimistic concurrency: the version check and the write are one atomic UPDATE,
  // so two editors saving from the same base can't both win.
  const where =
    input.baseVersion === undefined
      ? eq(documents.id, docId)
      : and(eq(documents.id, docId), eq(documents.version, input.baseVersion));
  const [row] = await db
    .update(documents)
    .set(patch)
    .where(where)
    .returning({ updatedAt: documents.updatedAt, version: documents.version });

  if (!row) {
    const latest = await getDocument(db, userId, docId);
    const who = latest.updatedBy && latest.updatedBy.id !== userId ? latest.updatedBy.name : "another session";
    throw conflict(`This document was changed by ${who} since you opened it`, {
      latestVersion: latest.version,
      updatedBy: latest.updatedBy,
      updatedAt: latest.updatedAt,
    });
  }
  return { updatedAt: new Date(row.updatedAt).toISOString(), version: row.version };
}

export async function deleteDocument(db: Db, userId: string, docId: string) {
  await requireAccess(db, userId, docId, "delete");
  await db.delete(documents).where(eq(documents.id, docId));
}

export async function listShares(db: Db, userId: string, docId: string): Promise<ShareEntry[]> {
  await requireAccess(db, userId, docId, "read");
  return db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      color: users.color,
      role: documentShares.role,
    })
    .from(documentShares)
    .innerJoin(users, eq(users.id, documentShares.userId))
    .where(eq(documentShares.documentId, docId))
    .orderBy(users.name);
}

export async function shareDocument(
  db: Db,
  userId: string,
  docId: string,
  input: { email: string; role: ShareRole },
): Promise<ShareEntry> {
  const { doc } = await requireAccess(db, userId, docId, "share");
  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.email, input.email.trim().toLowerCase()))
    .limit(1);
  if (!target) throw badRequest(`No user found with email ${input.email}`);
  if (target.id === doc.ownerId) throw badRequest("You already own this document");

  await db
    .insert(documentShares)
    .values({ documentId: docId, userId: target.id, role: input.role })
    .onConflictDoUpdate({
      target: [documentShares.documentId, documentShares.userId],
      set: { role: input.role },
    });

  return { userId: target.id, name: target.name, email: target.email, color: target.color, role: input.role };
}

export async function removeShare(db: Db, userId: string, docId: string, targetUserId: string) {
  await requireAccess(db, userId, docId, "share");
  await db
    .delete(documentShares)
    .where(and(eq(documentShares.documentId, docId), eq(documentShares.userId, targetUserId)));
}
