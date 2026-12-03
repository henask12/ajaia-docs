"use client";

import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { CommentThread } from "@/server/comments";
import { locate, runsFor, textIndex } from "./comment-anchors";

/**
 * Comment threads for a document: loading, live refresh, highlighting in the editor,
 * and working out which threads lost their anchor text ("detached").
 *
 * @param stamp     changes whenever comments change server-side (from the heartbeat)
 * @param contentKey changes whenever the document content changes (detached check)
 */
export function useComments({
  docId,
  stamp,
  editor,
  contentKey,
}: {
  docId: string;
  stamp: string | null;
  editor: Editor | null;
  contentKey: unknown;
}) {
  const [threads, setThreads] = useState<CommentThread[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Initial load, then reload whenever someone (anyone) changes comments.
  useEffect(() => {
    let cancelled = false;
    api<{ threads: CommentThread[] }>(`/api/documents/${docId}/comments`)
      .then((r) => !cancelled && setThreads(r.threads))
      .catch(() => !cancelled && setThreads((t) => t ?? []));
    return () => {
      cancelled = true;
    };
  }, [docId, stamp]);

  /** Reload right after this user's own change, without waiting for the next heartbeat. */
  const reload = useCallback(async () => {
    try {
      setThreads((await api<{ threads: CommentThread[] }>(`/api/documents/${docId}/comments`)).threads);
    } catch {
      // keep what we have
    }
  }, [docId]);

  // Highlight open threads in the text (decorations: never saved into the document).
  useEffect(() => {
    if (!editor || !threads) return;
    const anchors = threads
      .filter((t) => !t.resolved)
      .map(({ id, quote, occurrence, prefix, suffix }) => ({ id, quote, occurrence, prefix, suffix }));
    editor.commands.setCommentAnchors(anchors, activeId);
  }, [editor, threads, activeId]);

  const detachedIds = useMemo(() => {
    const set = new Set<string>();
    if (!editor || !threads) return set;
    const idx = textIndex(editor.state.doc);
    for (const t of threads) if (!locate(idx, t)) set.add(t.id);
    return set;
    // contentKey stands in for "the document text changed".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, threads, contentKey]);

  /** Scroll the editor so the thread's highlighted text is in view. */
  const scrollToThread = useCallback(
    (id: string) => {
      const t = threads?.find((x) => x.id === id);
      if (!t || !editor) return;
      const idx = textIndex(editor.state.doc);
      const found = locate(idx, t);
      const first = found && runsFor(idx, found)[0];
      if (!first) return;
      const top = editor.view.coordsAtPos(first[0]).top + window.scrollY;
      window.scrollTo({ top: top - 220, behavior: "smooth" });
    },
    [editor, threads],
  );

  const openCount = threads?.filter((t) => !t.resolved).length ?? 0;

  return { threads, openCount, reload, activeId, setActiveId, detachedIds, scrollToThread };
}
