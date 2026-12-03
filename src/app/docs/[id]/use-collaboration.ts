"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { DocDetail } from "@/server/documents";
import type { Heartbeat, Viewer } from "@/server/presence";
import type { Autosave } from "./use-autosave";

/** One request per open tab every 4 s carries presence, change detection and comment updates. */
const HEARTBEAT_MS = 4000;

/**
 * The collaboration heartbeat.
 *
 * Each beat says "I'm here (and maybe typing)" and gets back who else is here, the
 * document's current version, and a stamp that changes when comments change. The full
 * document is fetched only when the version moved *and* this tab has nothing unsaved;
 * otherwise the next save surfaces a conflict instead of clobbering local edits.
 */
export function useCollaboration({
  docId,
  enabled,
  autosave,
  onRemoteChange,
}: {
  docId: string;
  enabled: boolean;
  autosave: Pick<Autosave, "isIdle" | "isTyping" | "baseVersion">;
  onRemoteChange: (latest: DocDetail) => void;
}) {
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [commentsStamp, setCommentsStamp] = useState<string | null>(null);

  // Latest callbacks without restarting the interval on every render.
  const latest = useRef({ autosave, onRemoteChange });
  useEffect(() => {
    latest.current = { autosave, onRemoteChange };
  });

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;

    const beat = async () => {
      if (document.visibilityState !== "visible") return;
      const { autosave } = latest.current;
      try {
        const hb = await api<Heartbeat>(`/api/documents/${docId}/presence`, {
          method: "POST",
          json: { editing: autosave.isTyping() },
        });
        if (stopped) return;
        setViewers(hb.viewers);
        setCommentsStamp(hb.commentsStamp);

        if (hb.version > autosave.baseVersion() && autosave.isIdle()) {
          const { document: doc } = await api<{ document: DocDetail }>(`/api/documents/${docId}`);
          // Re-check: the user may have started typing while that request was in flight.
          if (stopped || doc.version <= autosave.baseVersion() || !autosave.isIdle()) return;
          latest.current.onRemoteChange(doc);
        }
      } catch {
        // Transient network errors: the next beat retries.
      }
    };

    // Tell others right away when this tab goes away, instead of waiting for the timeout.
    const leave = () => {
      void fetch(`/api/documents/${docId}/presence`, { method: "DELETE", keepalive: true }).catch(() => {});
    };
    const onVisible = () => document.visibilityState === "visible" && void beat();

    void beat();
    const id = setInterval(beat, HEARTBEAT_MS);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(id);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onVisible);
      leave();
    };
  }, [docId, enabled]);

  return { viewers, commentsStamp };
}
