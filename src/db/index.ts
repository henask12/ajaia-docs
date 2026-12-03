import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import demo from "./demo-content.json";
import * as schema from "./schema";
import type { ShareRole } from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Creates tables if missing and upserts the demo users. Safe to run repeatedly.
 * Runs in one transaction behind an advisory lock: on serverless hosts several
 * instances can cold-start at once, and concurrent CREATE TABLEs would collide.
 */
export async function bootstrap(db: Db, seed?: (tx: Db) => Promise<void>) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(727274)`);
    for (const stmt of schema.BOOTSTRAP_SQL) {
      await tx.execute(sql.raw(stmt));
    }
    await tx
      .insert(schema.users)
      .values(schema.SEED_USERS)
      .onConflictDoNothing({ target: schema.users.id });
    if (seed) await seed(tx as unknown as Db);
  });
}

/**
 * One shared demo document so reviewers see sharing immediately. Runs only on an
 * empty DB. The same JSON feeds `npm run reset-demo` (scripts/reset-demo.mjs).
 */
async function seedDemoContent(db: Db) {
  const existing = await db.select({ id: schema.documents.id }).from(schema.documents).limit(1);
  if (existing.length > 0) return;
  const { id, ownerId, title, content, shares } = demo.welcome;
  await db.insert(schema.documents).values({ id, ownerId, title, content }).onConflictDoNothing();
  await db
    .insert(schema.documentShares)
    .values(shares.map((s) => ({ documentId: id, userId: s.userId, role: s.role as ShareRole })))
    .onConflictDoNothing();
  await db.insert(schema.documentVersions).values({
    id: crypto.randomUUID(),
    documentId: id,
    version: 1,
    title,
    content,
    authorId: ownerId,
    label: "Created",
  });
}

/** In-memory Postgres (PGlite) — used by tests, no disk or server needed. */
export async function createMemoryDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await bootstrap(db);
  return db;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  let db: Db;
  if (url) {
    // Hosted Postgres (Neon in production). Use Neon's *pooled* (-pooler) URL:
    // PgBouncer multiplexes the short-lived serverless connections. Prepared
    // statements are off because PgBouncer's transaction mode doesn't keep them.
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(url, { max: 5, prepare: false, idle_timeout: 20, connect_timeout: 15 });
    db = drizzle(client, { schema }) as unknown as Db;
  } else {
    // Local dev: embedded Postgres persisted to ./.data — zero setup.
    const { mkdirSync } = await import("node:fs");
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
    mkdirSync(dir, { recursive: true });
    db = drizzle(new PGlite(dir), { schema }) as unknown as Db;
  }
  await bootstrap(db, seedDemoContent);
  return db;
}

// Cache on globalThis so dev hot-reloads don't open a new connection each time.
const g = globalThis as unknown as { __ajaiaDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__ajaiaDb) {
    g.__ajaiaDb = connect().catch((err) => {
      g.__ajaiaDb = undefined;
      throw err;
    });
  }
  return g.__ajaiaDb;
}

export { schema };
