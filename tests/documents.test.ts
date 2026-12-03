import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb, type Db } from "@/db";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  listShares,
  removeShare,
  shareDocument,
  updateDocument,
} from "@/server/documents";
import { AppError } from "@/server/errors";

/** Runs the real service layer against an in-memory Postgres (PGlite). */
let db: Db;
beforeEach(async () => {
  db = await createMemoryDb();
});

async function expectError(p: Promise<unknown>, status: number) {
  const err = await p.then(
    () => null,
    (e) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).status).toBe(status);
}

describe("document lifecycle", () => {
  it("creates, renames, edits and reopens a document with formatting intact", async () => {
    const doc = await createDocument(db, "alice", {});
    expect(doc.title).toBe("Untitled document");
    expect(doc.access).toBe("owner");

    const html = "<h1>Plan</h1><p><strong>Bold</strong> <em>it</em> <u>u</u></p><ul><li><p>one</p></li></ul>";
    await updateDocument(db, "alice", doc.id, { title: "Q3 Plan", content: html });

    const reopened = await getDocument(db, "alice", doc.id);
    expect(reopened.title).toBe("Q3 Plan");
    expect(reopened.content).toBe(html);
  });

  it("strips dangerous markup before storing", async () => {
    const doc = await createDocument(db, "alice", {
      content: `<p onclick="x()">hi</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a>`,
    });
    expect(doc.content).not.toMatch(/script|onclick|javascript:/);
    expect(doc.content).toContain("<p>hi</p>");
  });
});

describe("conflict detection", () => {
  it("rejects a save based on a stale version and reports who changed it", async () => {
    const doc = await createDocument(db, "alice", { content: "<p>v1</p>" });
    await shareDocument(db, "alice", doc.id, { email: "bob@ajaia.dev", role: "editor" });
    expect(doc.version).toBe(1);

    // Alice and Bob both opened version 1. Bob saves first and wins.
    const bobSave = await updateDocument(db, "bob", doc.id, { content: "<p>Bob</p>", baseVersion: 1 });
    expect(bobSave.version).toBe(2);

    // Alice's save is still based on v1, so it's rejected instead of overwriting Bob.
    const err = await updateDocument(db, "alice", doc.id, { content: "<p>Alice</p>", baseVersion: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(409);
    expect(err.message).toContain("Bob Okafor");
    expect(err.details).toMatchObject({ latestVersion: 2, updatedBy: { id: "bob" } });
    expect((await getDocument(db, "alice", doc.id)).content).toBe("<p>Bob</p>");

    // After rebasing on the latest version, Alice's save goes through.
    const aliceSave = await updateDocument(db, "alice", doc.id, { content: "<p>Alice</p>", baseVersion: 2 });
    expect(aliceSave.version).toBe(3);
    const latest = await getDocument(db, "bob", doc.id);
    expect(latest).toMatchObject({ version: 3, content: "<p>Alice</p>", updatedBy: { id: "alice", name: "Alice Chen" } });
  });

  it("checks permissions before reporting a conflict", async () => {
    const doc = await createDocument(db, "alice", {});
    await updateDocument(db, "alice", doc.id, { title: "x", baseVersion: 1 });
    // Carol has no access: she gets 404, not a 409 that would leak the doc's existence.
    await expectError(updateDocument(db, "carol", doc.id, { title: "y", baseVersion: 1 }), 404);
  });
});

describe("sharing", () => {
  it("separates owned and shared documents and enforces roles", async () => {
    const doc = await createDocument(db, "alice", { title: "Roadmap" });

    // Before sharing, Bob can't even see it (404, not 403, so ids don't leak).
    await expectError(getDocument(db, "bob", doc.id), 404);

    await shareDocument(db, "alice", doc.id, { email: "BOB@ajaia.dev", role: "viewer" });

    const bobList = await listDocuments(db, "bob");
    expect(bobList.owned).toHaveLength(0);
    expect(bobList.shared.map((d) => [d.title, d.access])).toEqual([["Roadmap", "viewer"]]);

    const aliceList = await listDocuments(db, "alice");
    expect(aliceList.owned[0].sharedWith).toBe(1);

    // Viewer can read but not edit, share or delete.
    expect((await getDocument(db, "bob", doc.id)).access).toBe("viewer");
    await expectError(updateDocument(db, "bob", doc.id, { content: "<p>hack</p>" }), 403);
    await expectError(shareDocument(db, "bob", doc.id, { email: "carol@ajaia.dev", role: "editor" }), 403);
    await expectError(deleteDocument(db, "bob", doc.id), 403);

    // Upgrading to editor lets Bob edit (re-sharing updates the role, no duplicate).
    await shareDocument(db, "alice", doc.id, { email: "bob@ajaia.dev", role: "editor" });
    await updateDocument(db, "bob", doc.id, { content: "<p>Bob was here</p>" });
    expect((await getDocument(db, "alice", doc.id)).content).toBe("<p>Bob was here</p>");
    expect(await listShares(db, "alice", doc.id)).toHaveLength(1);

    // Revoking removes access again.
    await removeShare(db, "alice", doc.id, "bob");
    await expectError(getDocument(db, "bob", doc.id), 404);
  });

  it("rejects unknown users and sharing with yourself", async () => {
    const doc = await createDocument(db, "alice", {});
    await expectError(shareDocument(db, "alice", doc.id, { email: "nobody@ajaia.dev", role: "viewer" }), 400);
    await expectError(shareDocument(db, "alice", doc.id, { email: "alice@ajaia.dev", role: "viewer" }), 400);
  });

  it("deleting a document removes it for collaborators too", async () => {
    const doc = await createDocument(db, "alice", {});
    await shareDocument(db, "alice", doc.id, { email: "carol@ajaia.dev", role: "editor" });
    await deleteDocument(db, "alice", doc.id);
    expect((await listDocuments(db, "carol")).shared).toHaveLength(0);
  });
});
