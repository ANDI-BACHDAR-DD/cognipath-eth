"use client";

import { useCallback, useMemo, useState } from "react";
import type { StudioRun } from "@/lib/studio";
import type { Landmark, Sign } from "@/lib/venue/types";

/** The scenario as it stands on the plan now: what was added, and what is shut. */
export type Draft = { signs: Sign[]; landmarks: Landmark[]; blocked: string[]; barred: string[] };
/** The engine keeps what people have read in 32 bits. */
export const MOST_SIGNS = 32;
export const MOST_LANDMARKS = 12;

const draftOf = (run: StudioRun): Draft => ({ signs: run.signs, landmarks: [], blocked: run.blocked, barred: [] });
type History = { now: Draft; past: Draft[]; /** What the last change was about. Moving one slider is one step back, not fifty. */ about: string | null };

/** The working copy of a scenario, with undo. */
export function useDraft(run: StudioRun) {
  const [{ now, past }, set] = useState<History>(() => ({ now: draftOf(run), past: [], about: null }));
  const change = useCallback((edit: (draft: Draft) => Draft, about: string | null = null) => set((h) => ({ now: edit(h.now), past: about !== null && about === h.about ? h.past : [...h.past.slice(-49), h.now], about })), []);
  const undo = useCallback(() => set((h) => (h.past.length ? { now: h.past.at(-1)!, past: h.past.slice(0, -1), about: null } : h)), []);
  const reset = useCallback((to: StudioRun) => set({ now: draftOf(to), past: [], about: null }), []);
  const load = useCallback((to: Draft) => set({ now: to, past: [], about: null }), []);
  const changed = useMemo(() => JSON.stringify(now) !== JSON.stringify(draftOf(run)), [now, run]);
  return { draft: now, change, undo, reset, load, changed, canUndo: past.length > 0 };
}
