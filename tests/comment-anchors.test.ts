import { describe, expect, it } from "vitest";
import { locate, quoteForRange, runsFor, type TextIndex } from "@/app/docs/[id]/comment-anchors";

/** Build a text index like the editor would: block breaks become "\n" with position -1. */
function index(text: string): TextIndex {
  let p = 1;
  const pos = [...text].map((ch) => (ch === "\n" ? (p += 2, -1) : p++));
  return { text, pos };
}

/** Make an anchor for the nth occurrence of `quote` in `text`. */
function anchorFor(text: string, quote: string, nth = 0) {
  const idx = index(text);
  let at = -1;
  for (let i = 0; i <= nth; i++) at = text.indexOf(quote, at + 1);
  return quoteForRange(idx, idx.pos[at], idx.pos[at + quote.length - 1] + 1)!;
}

const original = "This document is owned by Alice.\nAs Alice, share a document with Carol.";

describe("comment anchors", () => {
  it("captures the quote, its occurrence and surrounding context", () => {
    const a = anchorFor(original, "document", 1);
    expect(a).toMatchObject({ quote: "document", occurrence: 1 });
    expect(a.prefix.endsWith("share a ")).toBe(true);
    expect(a.suffix.startsWith(" with Carol")).toBe(true);
  });

  it("trims whitespace from the selection edges", () => {
    const idx = index("Hello   world");
    const a = quoteForRange(idx, idx.pos[5], idx.pos[12] + 1)!;
    expect(a.quote).toBe("world");
  });

  it("re-finds the right occurrence after text above it changes", () => {
    const a = anchorFor(original, "document", 1);
    const edited = "Intro paragraph.\nThis document is owned by Alice.\nAs Alice, share a document with Carol.";
    const found = locate(index(edited), a)!;
    expect(edited.slice(found[0] - 8, found[1])).toBe("share a document");
  });

  it("detaches instead of jumping to a different occurrence when the commented text is replaced", () => {
    // Regression: renaming "This document" used to move the comment onto "a document" further down.
    const a = anchorFor(original, "document", 0);
    const edited = original.replace("This document is owned", "This workspace is owned");
    expect(locate(index(edited), a)).toBeNull();
  });

  it("survives small edits right next to the quote", () => {
    const a = anchorFor(original, "Alice", 0);
    const edited = original.replace("owned by Alice.", "owned by Alice and Bob.");
    const found = locate(index(edited), a)!;
    expect(edited.slice(found[0] - 9, found[1])).toBe("owned by Alice");
  });

  it("returns null when the quote is gone entirely", () => {
    expect(locate(index("Totally different"), anchorFor(original, "Carol"))).toBeNull();
  });

  it("splits a quote spanning blocks into separate decoration runs", () => {
    const idx = index("ab\ncd");
    const a = quoteForRange(idx, idx.pos[1], idx.pos[3] + 1)!;
    expect(a.quote).toBe("b\nc");
    expect(runsFor(idx, locate(idx, a)!)).toEqual([
      [2, 3],
      [5, 6],
    ]);
  });
});
