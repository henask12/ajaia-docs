import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb, type Db } from "@/db";
import { addComment, deleteComment, listComments, setResolved } from "@/server/comments";
import { createDocument, getDocument, shareDocument, updateDocument } from "@/server/documents";
import { AppError } from "@/server/errors";
import { exportFilename, toHtmlFile, toMarkdown } from "@/server/export";
import { heartbeat, leave } from "@/server/presence";
import { getVersion, listVersions, restoreVersion } from "@/server/versions";

let db: Db;
beforeEach(async () => {
  db = await createMemoryDb();
});
afterEach(() => {
  vi.useRealTimers();
});

async function status(p: Promise<unknown>) {
  const err = await p.then(() => null, (e) => e);
  return err instanceof AppError ? err.status : err;
}

/** Alice owns a doc; Bob can edit; Carol can view. */
async function setup() {
  const doc = await createDocument(db, "alice", { title: "Plan", content: "<p>v1</p>" });
  await shareDocument(db, "alice", doc.id, { email: "bob@ajaia.dev", role: "editor" });
  await shareDocument(db, "alice", doc.id, { email: "carol@ajaia.dev", role: "viewer" });
  return doc;
}

describe("version history", () => {
  it("groups one person's autosaves into a session, and starts a new entry for another author", async () => {
    const doc = await setup();
    await updateDocument(db, "alice", doc.id, { content: "<p>v2</p>" });
    await updateDocument(db, "alice", doc.id, { content: "<p>v3</p>" });
    await updateDocument(db, "bob", doc.id, { content: "<p>v4</p>" });

    const versions = await listVersions(db, "carol", doc.id); // viewers can read history
    expect(versions.map((v) => [v.author?.id, v.label, v.version])).toEqual([
      ["bob", null, 4],
      ["alice", null, 3], // v2 and v3 coalesced into one session entry
      ["alice", "Created", 1],
    ]);
  });

  it("starts a new session after a pause in editing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    const doc = await setup();
    await updateDocument(db, "alice", doc.id, { content: "<p>morning</p>" });
    vi.setSystemTime(new Date("2026-12-01T10:20:00Z")); // 20 minutes later
    await updateDocument(db, "alice", doc.id, { content: "<p>later</p>" });
    expect((await listVersions(db, "alice", doc.id)).filter((v) => !v.label)).toHaveLength(2);
  });

  it("restores an earlier version as a new, labelled save", async () => {
    const doc = await setup();
    await updateDocument(db, "bob", doc.id, { title: "Bob's title", content: "<p>bob</p>" });
    const created = (await listVersions(db, "alice", doc.id)).find((v) => v.label === "Created")!;
    expect((await getVersion(db, "carol", doc.id, created.id)).content).toBe("<p>v1</p>");

    const res = await restoreVersion(db, "bob", doc.id, created.id);
    const current = await getDocument(db, "alice", doc.id);
    expect(current).toMatchObject({ title: "Plan", content: "<p>v1</p>", version: res.version });
    expect(res.version).toBe(3);
    const [latest] = await listVersions(db, "alice", doc.id);
    expect(latest.label).toMatch(/^Restored version from /);
  });

  it("only lets editors restore, and hides history from people without access", async () => {
    const doc = await setup();
    const [v] = await listVersions(db, "alice", doc.id);
    expect(await status(restoreVersion(db, "carol", doc.id, v.id))).toBe(403);
    expect(await status(listVersions(db, "nobody-here", doc.id))).toBe(404);
    expect(await status(getVersion(db, "alice", doc.id, crypto.randomUUID()))).toBe(404);
  });
});

describe("comments", () => {
  it("lets viewers comment and reply, grouped into threads", async () => {
    const doc = await setup();
    const c = await addComment(db, "carol", doc.id, { body: "Is v1 final?", quote: "v1" });
    await addComment(db, "alice", doc.id, { body: "Not yet", parentId: c.id });

    const threads = await listComments(db, "bob", doc.id);
    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({ quote: "v1", body: "Is v1 final?", author: { id: "carol" } });
    expect(threads[0].replies.map((r) => [r.author.id, r.body])).toEqual([["alice", "Not yet"]]);
  });

  it("validates threads and replies", async () => {
    const doc = await setup();
    expect(await status(addComment(db, "bob", doc.id, { body: "no anchor" }))).toBe(400);
    expect(await status(addComment(db, "bob", doc.id, { body: "   ", quote: "v1" }))).toBe(400);
    const c = await addComment(db, "bob", doc.id, { body: "x", quote: "v1" });
    const r = await addComment(db, "bob", doc.id, { body: "reply", parentId: c.id });
    expect(await status(addComment(db, "bob", doc.id, { body: "nested", parentId: r.id }))).toBe(400);
    expect(await status(addComment(db, "nobody-here", doc.id, { body: "hi", quote: "v1" }))).toBe(404);
  });

  it("enforces who may resolve and delete, and re-opens a thread on reply", async () => {
    const doc = await setup();
    const bobs = await addComment(db, "bob", doc.id, { body: "Bob's note", quote: "v1" });

    expect(await status(setResolved(db, "carol", doc.id, bobs.id, true))).toBe(403); // viewer, not author
    await setResolved(db, "alice", doc.id, bobs.id, true); // owner can
    expect((await listComments(db, "bob", doc.id))[0].resolved).toBe(true);

    await addComment(db, "carol", doc.id, { body: "Wait, one more thing", parentId: bobs.id });
    expect((await listComments(db, "bob", doc.id))[0].resolved).toBe(false);

    expect(await status(deleteComment(db, "carol", doc.id, bobs.id))).toBe(403); // not hers
    await deleteComment(db, "alice", doc.id, bobs.id); // owner can, replies go with it
    expect(await listComments(db, "bob", doc.id)).toHaveLength(0);
  });
});

describe("presence", () => {
  it("reports other people with the doc open, and drops them when they leave", async () => {
    const doc = await setup();
    await heartbeat(db, "bob", doc.id, true);
    await heartbeat(db, "carol", doc.id, false);

    const seenByAlice = await heartbeat(db, "alice", doc.id, false);
    expect(seenByAlice.viewers.map((v) => [v.id, v.editing])).toEqual([
      ["bob", true],
      ["carol", false],
    ]); // never includes yourself
    expect(seenByAlice.version).toBe(1);

    await leave(db, "bob", doc.id);
    expect((await heartbeat(db, "alice", doc.id, false)).viewers.map((v) => v.id)).toEqual(["carol"]);
  });

  it("changes the version and comment stamp when content or comments change", async () => {
    const doc = await setup();
    const before = await heartbeat(db, "alice", doc.id, false);
    await updateDocument(db, "bob", doc.id, { content: "<p>new</p>" });
    await addComment(db, "carol", doc.id, { body: "hm", quote: "new" });
    const after = await heartbeat(db, "alice", doc.id, false);
    expect(after.version).toBe(before.version + 1);
    expect(after.updatedBy?.id).toBe("bob");
    expect(after.commentsStamp).not.toBe(before.commentsStamp);
  });

  it("requires access", async () => {
    const doc = await setup();
    expect(await status(heartbeat(db, "nobody-here", doc.id, false))).toBe(404);
  });
});

describe("export", () => {
  const html =
    "<h1>Plan</h1><p><strong>Bold</strong>, <em>italic</em>, <u>under</u>, <s>gone</s> and <mark>marked</mark>.</p>" +
    "<ul><li><p>one</p></li><li><p>two</p></li></ul><ol><li><p>first</p></li></ol><blockquote><p>quote</p></blockquote>";

  it("converts to Markdown without duplicating a leading title", () => {
    const md = toMarkdown("Plan", html);
    expect(md.startsWith("# Plan\n")).toBe(true);
    expect(md.match(/# Plan/g)).toHaveLength(1);
    expect(md).toContain("**Bold**, *italic*, <u>under</u>, ~~gone~~ and ==marked==.");
    expect(md).toContain("- one\n- two");
    expect(md).toMatch(/^1\. first$/m);
    expect(md).toContain("> quote");
  });

  it("adds the title when the body doesn't start with it", () => {
    expect(toMarkdown("Notes", "<p>hello</p>")).toBe("# Notes\n\nhello\n");
  });

  it("produces a standalone HTML file with an escaped title and a safe filename", () => {
    const file = toHtmlFile("<Q3> & plan", "<p>x</p>");
    expect(file).toContain("<title>&lt;Q3&gt; &amp; plan</title>");
    expect(exportFilename("Q3 Launch Plan: Final!", "md")).toBe("q3-launch-plan-final.md");
    expect(exportFilename("???", "html")).toBe("document.html");
  });
});
