import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

/**
 * Comments are anchored to *quoted text* (plus which occurrence of it), not to marks in
 * the document HTML. That keeps comments out of the content, so viewers can comment
 * without edit rights, and a comment whose text was edited away shows as "detached"
 * instead of silently vanishing.
 */
export type Anchor = { id: string; quote: string; occurrence: number; prefix: string; suffix: string };
export type AnchorText = Omit<Anchor, "id">;

/** How much surrounding text is stored on each side of a quote to re-find it later. */
export const CONTEXT_CHARS = 32;
/** Below this context similarity, a match is "some other occurrence", and the comment is detached. */
const MIN_CONTEXT_SCORE = 0.3;

/** Flattened document text plus, for each character, its ProseMirror position (-1 = block break). */
export type TextIndex = { text: string; pos: number[] };

export function textIndex(doc: PMNode): TextIndex {
  let text = "";
  const pos: number[] = [];
  doc.descendants((node, p) => {
    if (node.isText && node.text) {
      for (let i = 0; i < node.text.length; i++) {
        text += node.text[i];
        pos.push(p + i);
      }
    } else if (node.isBlock && text.length > 0 && !text.endsWith("\n")) {
      text += "\n";
      pos.push(-1);
    }
    return true;
  });
  return { text, pos };
}

/** Turn a document range into a quote (+ surrounding context) that can be found again later. */
export function quoteForRange(idx: TextIndex, from: number, to: number): AnchorText | null {
  let i = idx.pos.findIndex((p) => p >= from);
  let j = -1;
  for (let k = idx.pos.length - 1; k >= 0; k--) {
    if (idx.pos[k] !== -1 && idx.pos[k] < to) {
      j = k + 1;
      break;
    }
  }
  if (i === -1 || j <= i) return null;
  while (i < j && /\s/.test(idx.text[i])) i++;
  while (j > i && /\s/.test(idx.text[j - 1])) j--;
  if (j <= i) return null;

  const quote = idx.text.slice(i, j);
  let occurrence = 0;
  for (let at = idx.text.indexOf(quote); at !== -1 && at < i; at = idx.text.indexOf(quote, at + 1)) occurrence++;
  return {
    quote,
    occurrence,
    prefix: idx.text.slice(Math.max(0, i - CONTEXT_CHARS), i),
    suffix: idx.text.slice(j, j + CONTEXT_CHARS),
  };
}

function commonSuffix(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function commonPrefix(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/**
 * Find where an anchor currently lives: [from, to) in text-index space, or null if detached.
 * Every occurrence of the quote is scored by how well its surroundings match the stored
 * context, so "document" in "This document is…" isn't confused with a later "a document".
 */
export function locate(idx: TextIndex, anchor: AnchorText): [number, number] | null {
  const { quote, prefix, suffix } = anchor;
  if (!quote) return null;
  const matches: number[] = [];
  for (let at = idx.text.indexOf(quote); at !== -1; at = idx.text.indexOf(quote, at + 1)) matches.push(at);
  if (matches.length === 0) return null;

  const contextLen = prefix.length + suffix.length;
  if (contextLen === 0) {
    // No context (start of an empty-ish doc): fall back to the occurrence index.
    const at = matches[Math.min(anchor.occurrence, matches.length - 1)];
    return [at, at + quote.length];
  }

  let best = { at: -1, score: -1, dist: Infinity };
  matches.forEach((at, n) => {
    const before = idx.text.slice(Math.max(0, at - prefix.length), at);
    const after = idx.text.slice(at + quote.length, at + quote.length + suffix.length);
    const score = (commonSuffix(before, prefix) + commonPrefix(after, suffix)) / contextLen;
    const dist = Math.abs(n - anchor.occurrence);
    if (score > best.score || (score === best.score && dist < best.dist)) best = { at, score, dist };
  });
  return best.score >= MIN_CONTEXT_SCORE ? [best.at, best.at + quote.length] : null;
}

/** Document positions for a located anchor: contiguous runs, since quotes can span formatting/blocks. */
export function runsFor(idx: TextIndex, [s, e]: [number, number]): [number, number][] {
  const runs: [number, number][] = [];
  for (let k = s; k < e; k++) {
    const p = idx.pos[k];
    if (p === -1) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === p) last[1] = p + 1;
    else runs.push([p, p + 1]);
  }
  return runs;
}

const key = new PluginKey<DecorationSet>("commentAnchors");

/** Fired on the editor's DOM element when a highlighted anchor is clicked; `detail` is the comment id. */
export const ANCHOR_CLICK_EVENT = "comment-anchor-click";

type Storage = { anchors: Anchor[]; activeId: string | null };

function build(doc: PMNode, storage: Storage) {
  if (storage.anchors.length === 0) return DecorationSet.empty;
  const idx = textIndex(doc);
  const decos: Decoration[] = [];
  for (const a of storage.anchors) {
    const found = locate(idx, a);
    if (!found) continue;
    for (const [from, to] of runsFor(idx, found)) {
      decos.push(
        Decoration.inline(
          from,
          to,
          { class: a.id === storage.activeId ? "comment-anchor is-active" : "comment-anchor", "data-comment-id": a.id },
          { commentId: a.id },
        ),
      );
    }
  }
  return DecorationSet.create(doc, decos);
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    commentAnchors: {
      /** Replace the highlighted comment anchors (and which one is active). */
      setCommentAnchors: (anchors: Anchor[], activeId: string | null) => ReturnType;
    };
  }
}

export const CommentAnchors = Extension.create<Record<string, never>, Storage>({
  name: "commentAnchors",

  addStorage() {
    return { anchors: [], activeId: null };
  },

  addCommands() {
    return {
      setCommentAnchors:
        (anchors, activeId) =>
        ({ tr, dispatch }) => {
          this.storage.anchors = anchors;
          this.storage.activeId = activeId;
          if (dispatch) tr.setMeta(key, true).setMeta("addToHistory", false);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, { doc }) => build(doc, storage),
          apply: (tr, old, _prev, next) => (tr.docChanged || tr.getMeta(key) ? build(next.doc, storage) : old),
        },
        props: {
          decorations: (state) => key.getState(state),
          handleClick: (view: EditorView, pos: number) => {
            const hit = key.getState(view.state)?.find(pos, pos)[0];
            const id = (hit?.spec as { commentId?: string } | undefined)?.commentId;
            if (id) view.dom.dispatchEvent(new CustomEvent(ANCHOR_CLICK_EVENT, { detail: id, bubbles: true }));
            return false;
          },
        },
      }),
    ];
  },
});
