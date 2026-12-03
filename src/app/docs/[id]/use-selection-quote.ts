"use client";

import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useState } from "react";
import { quoteForRange, textIndex, type AnchorText } from "./comment-anchors";

const MAX_QUOTE = 500;

export type SelectionQuote = AnchorText & { top: number; left: number };

/**
 * Tracks the user's text selection inside the editor and turns it into a comment anchor
 * (quote + context) plus a screen position for the floating "Comment" button.
 *
 * Reads the DOM selection rather than ProseMirror's, so it also works for viewers,
 * whose editor isn't editable.
 */
export function useSelectionQuote(editor: Editor | null, enabled: boolean) {
  const [popover, setPopover] = useState<SelectionQuote | null>(null);

  const read = useCallback((): SelectionQuote | null => {
    if (!editor) return null;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!editor.view.dom.contains(range.commonAncestorContainer)) return null;
    try {
      const a = editor.view.posAtDOM(range.startContainer, range.startOffset);
      const b = editor.view.posAtDOM(range.endContainer, range.endOffset);
      const q = quoteForRange(textIndex(editor.state.doc), Math.min(a, b), Math.max(a, b));
      if (!q || q.quote.length > MAX_QUOTE) return null;
      const rect = range.getBoundingClientRect();
      return { ...q, top: rect.bottom + 8, left: rect.left + rect.width / 2 };
    } catch {
      return null;
    }
  }, [editor]);

  useEffect(() => {
    if (!editor || !enabled) return;
    const dom = editor.view.dom;
    const onUp = () => setTimeout(() => setPopover(read()), 0);
    const hide = () => setPopover(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    dom.addEventListener("mouseup", onUp);
    dom.addEventListener("keyup", onUp);
    window.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onKey);
    return () => {
      dom.removeEventListener("mouseup", onUp);
      dom.removeEventListener("keyup", onUp);
      window.removeEventListener("scroll", hide);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onKey);
    };
  }, [editor, enabled, read]);

  return { popover, read, clear: () => setPopover(null) };
}
