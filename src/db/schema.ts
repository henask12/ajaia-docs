import { boolean, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  title: text("title").notNull().default(""),
  color: text("color").notNull(),
});

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id),
  title: text("title").notNull(),
  /** Sanitized HTML produced by the editor (or by a file import). */
  content: text("content").notNull().default(""),
  /** Incremented on every save; used for optimistic concurrency (stale writes get 409). */
  version: integer("version").notNull().default(1),
  updatedBy: text("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documentShares = pgTable(
  "document_shares",
  {
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role", { enum: ["viewer", "editor"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.userId] })],
);

/**
 * Version history. Autosave fires every second while typing, so consecutive saves by the
 * same person are coalesced into one "editing session" row (like Google Docs' history).
 */
export const documentVersions = pgTable("document_versions", {
  id: uuid("id").primaryKey(),
  documentId: uuid("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  authorId: text("author_id").references(() => users.id),
  /** Set for milestone entries ("Created", "Imported from x.md", "Restored …"); null for edit sessions. */
  label: text("label"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Comments anchor to quoted text (not to marks in the content), so viewers can comment without editing. */
export const comments = pgTable("comments", {
  id: uuid("id").primaryKey(),
  documentId: uuid("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  authorId: text("author_id")
    .notNull()
    .references(() => users.id),
  /** Replies point at their thread's top-level comment. */
  parentId: uuid("parent_id"),
  quote: text("quote").notNull().default(""),
  /** Which occurrence of `quote` in the document text the comment was made on (0-based). */
  occurrence: integer("occurrence").notNull().default(0),
  /** ~32 chars of text before/after the quote, used to re-find the right occurrence after edits. */
  prefix: text("prefix").notNull().default(""),
  suffix: text("suffix").notNull().default(""),
  body: text("body").notNull(),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Who has a document open right now (heartbeat every few seconds). */
export const documentPresence = pgTable(
  "document_presence",
  {
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    editing: boolean("editing").notNull().default(false),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.userId] })],
);

export type User = typeof users.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type ShareRole = "viewer" | "editor";

/**
 * Idempotent DDL, run once per process on first DB access. For this scope it
 * replaces a migration tool: reviewers get a working DB with zero setup.
 */
export const BOOTSTRAP_SQL = [
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL UNIQUE,
    title text NOT NULL DEFAULT '',
    color text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id uuid PRIMARY KEY,
    owner_id text NOT NULL REFERENCES users(id),
    title text NOT NULL,
    content text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS documents_owner_idx ON documents(owner_id)`,
  // Added for conflict detection; ALTER ... IF NOT EXISTS upgrades older databases in place.
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1`,
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS updated_by text REFERENCES users(id)`,
  `CREATE TABLE IF NOT EXISTS document_shares (
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id),
    role text NOT NULL CHECK (role IN ('viewer', 'editor')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS document_shares_user_idx ON document_shares(user_id)`,
  `CREATE TABLE IF NOT EXISTS document_versions (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version integer NOT NULL,
    title text NOT NULL,
    content text NOT NULL,
    author_id text REFERENCES users(id),
    label text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS document_versions_doc_idx ON document_versions(document_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS comments (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    author_id text NOT NULL REFERENCES users(id),
    parent_id uuid REFERENCES comments(id) ON DELETE CASCADE,
    quote text NOT NULL DEFAULT '',
    occurrence integer NOT NULL DEFAULT 0,
    body text NOT NULL,
    resolved boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS comments_doc_idx ON comments(document_id, created_at)`,
  `ALTER TABLE comments ADD COLUMN IF NOT EXISTS prefix text NOT NULL DEFAULT ''`,
  `ALTER TABLE comments ADD COLUMN IF NOT EXISTS suffix text NOT NULL DEFAULT ''`,
  `CREATE TABLE IF NOT EXISTS document_presence (
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id),
    editing boolean NOT NULL DEFAULT false,
    last_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, user_id)
  )`,
];

/** Demo accounts. Auth is mocked: you "sign in" by picking one of these. */
export const SEED_USERS: User[] = [
  { id: "alice", name: "Alice Chen", email: "alice@ajaia.dev", title: "Product Lead", color: "#8b5cf6" },
  { id: "bob", name: "Bob Okafor", email: "bob@ajaia.dev", title: "Staff Engineer", color: "#06b6d4" },
  { id: "carol", name: "Carol Diaz", email: "carol@ajaia.dev", title: "Designer", color: "#f472b6" },
];
