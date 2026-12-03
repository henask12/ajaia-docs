// Restores the shared demo database to its starting state:
// deletes every document (shares cascade) and re-creates the seeded Welcome doc.
// Reviewers all use the same demo DB, so run this before sending the link.
//
//   npm run reset-demo            (reads DATABASE_URL from .env.local)
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Put it in .env.local (see .env.example).");
  process.exit(1);
}

const { welcome } = JSON.parse(readFileSync(new URL("../src/db/demo-content.json", import.meta.url), "utf8"));
const sql = postgres(url, { max: 1, prepare: false });

try {
  await sql.begin(async (tx) => {
    const [{ count }] = await tx`SELECT count(*)::int AS count FROM documents`;
    await tx`DELETE FROM documents`;
    await tx`
      INSERT INTO documents (id, owner_id, title, content, version, updated_by, created_at, updated_at)
      VALUES (${welcome.id}, ${welcome.ownerId}, ${welcome.title}, ${welcome.content}, 1, NULL, now(), now())`;
    await tx`
      INSERT INTO document_versions (id, document_id, version, title, content, author_id, label)
      VALUES (gen_random_uuid(), ${welcome.id}, 1, ${welcome.title}, ${welcome.content}, ${welcome.ownerId}, 'Created')`;
    for (const s of welcome.shares) {
      await tx`INSERT INTO document_shares (document_id, user_id, role) VALUES (${welcome.id}, ${s.userId}, ${s.role})`;
    }
    console.log(`Removed ${count} document(s); restored "${welcome.title}" shared with ${welcome.shares.map((s) => `${s.userId} (${s.role})`).join(", ")}.`);
  });
} catch (err) {
  console.error("Reset failed:", err.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
