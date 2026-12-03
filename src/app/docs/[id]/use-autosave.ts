"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { SaveResult } from "@/server/documents";

export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
export type Conflict = { who: string; latestVersion: number };
type Patch = { title?: string; content?: string };

const SAVE_DELAY_MS = 800;
/** You count as "editing" (pencil badge for others) if you typed within this window. */
const TYPING_WINDOW_MS = 10_000;

/**
 * Debounced autosave with optimistic concurrency.
 *
 * - Edits are merged into one pending patch and sent ~800 ms after typing stops.
 * - Only one request is in flight; edits made meanwhile are sent right after.
 * - Every save carries the version it's based on. A 409 pauses autosave and
 *   exposes `conflict` so the UI can ask: discard local edits, or keep them.
 * - Failed patches are merged back, so nothing typed is ever dropped.
 */
export function useAutosave(docId: string, initial: { version: number; updatedAt: string }) {
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState(initial.updatedAt);
  const [version, setVersionState] = useState(initial.version);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const pending = useRef<Patch>({});
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The server version our local copy is based on. Refs, because async loops read them. */
  const versionRef = useRef(initial.version);
  /** While a conflict is unresolved, autosave pauses so we never overwrite blindly. */
  const blocked = useRef(false);
  const lastTyped = useRef(0);

  const setVersion = useCallback((v: number) => {
    versionRef.current = v;
    setVersionState(v);
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inFlight.current || blocked.current) return;

    inFlight.current = true;
    // Keep sending until nothing new was typed while the last request was in flight.
    while (Object.keys(pending.current).length > 0) {
      const patch = pending.current;
      pending.current = {};
      setSaveState("saving");
      try {
        const res = await api<SaveResult>(`/api/documents/${docId}`, {
          method: "PATCH",
          json: { ...patch, baseVersion: versionRef.current },
        });
        setVersion(res.version);
        setLastSaved(res.updatedAt);
        setSaveError(null);
        setSaveState("saved");
      } catch (e) {
        pending.current = { ...patch, ...pending.current }; // newer edits win
        if (e instanceof ApiError && e.status === 409) {
          const by = e.data.updatedBy as { name?: string } | null;
          blocked.current = true;
          setConflict({ who: by?.name ?? "someone else", latestVersion: Number(e.data.latestVersion) });
          setSaveState("conflict");
        } else {
          setSaveError((e as Error).message);
          setSaveState("error");
        }
        break;
      }
    }
    inFlight.current = false;
  }, [docId, setVersion]);

  const queue = useCallback(
    (patch: Patch) => {
      pending.current = { ...pending.current, ...patch };
      lastTyped.current = Date.now();
      if (blocked.current) return; // keep collecting edits; the conflict UI decides what happens
      setSaveState("dirty");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  /** True when there's nothing unsaved, so it's safe to apply someone else's changes. */
  const isIdle = useCallback(
    () => !blocked.current && !inFlight.current && Object.keys(pending.current).length === 0,
    [],
  );

  const isTyping = useCallback(() => Date.now() - lastTyped.current < TYPING_WINDOW_MS, []);
  const baseVersion = useCallback(() => versionRef.current, []);

  /** The local copy now matches this server snapshot (after applying a remote change or a restore). */
  const markSynced = useCallback(
    (v: number, updatedAt: string) => {
      setVersion(v);
      setLastSaved(updatedAt);
    },
    [setVersion],
  );

  /** Conflict, option 1: throw away local edits (the caller loads the latest copy). */
  const discardLocal = useCallback(() => {
    pending.current = {};
    blocked.current = false;
    setConflict(null);
    setSaveState("saved");
  }, []);

  /** Conflict, option 2: rebase local edits on the latest version and save them over it. */
  const keepLocal = useCallback(
    async (patch: Patch) => {
      if (!conflict) return;
      setVersion(conflict.latestVersion);
      pending.current = patch;
      blocked.current = false;
      setConflict(null);
      await flush();
    },
    [conflict, flush, setVersion],
  );

  // Ctrl/Cmd+S saves now; warn before closing the tab with unsaved changes; save on unmount.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flush();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length > 0 || inFlight.current) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
      void flush();
    };
  }, [flush]);

  return {
    saveState,
    saveError,
    lastSaved,
    version,
    conflict,
    queue,
    flush,
    isIdle,
    isTyping,
    baseVersion,
    markSynced,
    discardLocal,
    keepLocal,
  };
}

export type Autosave = ReturnType<typeof useAutosave>;
