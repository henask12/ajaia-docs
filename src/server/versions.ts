import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { documents, documentVersions, users } from "@/db/schema";
import { notFound } from "./errors";
import { recordVersion, requireAccess, type SaveResult } from "./documents";

export type VersionSummary = {
  id: string;
  version: number;
  title: string;
  label: string | null;
  author: { id: string; name: string; color: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type VersionDetail = VersionSummary & { content: string };

const HISTORY_LIMIT = 100;

function toSummary(row: {
  v: typeof documentVersions.$inferSelect;
  author: { id: string | null; name: string | null; color: string | null } | null;
}): VersionSummary {
  return {
    id: row.v.id,
    version: row.v.version,
    title: row.v.title,
    label: row.v.label,
    author: row.author?.id ? { id: row.author.id, name: row.author.name!, color: row.author.color! } : null,
    createdAt: new Date(row.v.createdAt).toISOString(),
    updatedAt: new Date(row.v.updatedAt).toISOString(),
  };
}

/** Newest first. Anyone who can read the document can see its history. */
export async function listVersions(db: Db, userId: string, docId: string): Promise<VersionSummary[]> {
  await requireAccess(db, userId, docId, "read");
  const rows = await db
    .select({ v: documentVersions, author: { id: users.id, name: users.name, color: users.color } })
    .from(documentVersions)
    .leftJoin(users, eq(users.id, documentVersions.authorId))
    .where(eq(documentVersions.documentId, docId))
    .orderBy(desc(documentVersions.updatedAt))
    .limit(HISTORY_LIMIT);
  return rows.map(toSummary);
}

export async function getVersion(db: Db, userId: string, docId: string, versionId: string): Promise<VersionDetail> {
  await requireAccess(db, userId, docId, "read");
  const [row] = await db
    .select({ v: documentVersions, author: { id: users.id, name: users.name, color: users.color } })
    .from(documentVersions)
    .leftJoin(users, eq(users.id, documentVersions.authorId))
    .where(and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, docId)))
    .limit(1);
  if (!row) throw notFound("Version");
  return { ...toSummary(row), content: row.v.content };
}

/**
 * Make an old version current again. This is a normal save (version + 1), and it gets its
 * own labelled history entry, so a restore can itself be undone from the history.
 */
export async function restoreVersion(
  db: Db,
  userId: string,
  docId: string,
  versionId: string,
): Promise<SaveResult & { title: string; content: string }> {
  await requireAccess(db, userId, docId, "edit");
  const snap = await getVersion(db, userId, docId, versionId);
  const stamp = new Date(snap.updatedAt).toISOString();

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(documents)
      .set({
        title: snap.title,
        content: snap.content,
        version: sql`${documents.version} + 1`,
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, docId))
      .returning({ version: documents.version, updatedAt: documents.updatedAt });
    await recordVersion(tx as unknown as Db, {
      documentId: docId,
      version: row.version,
      title: snap.title,
      content: snap.content,
      authorId: userId,
      label: `Restored version from ${stamp}`,
    });
    return {
      version: row.version,
      updatedAt: new Date(row.updatedAt).toISOString(),
      title: snap.title,
      content: snap.content,
    };
  });
}
