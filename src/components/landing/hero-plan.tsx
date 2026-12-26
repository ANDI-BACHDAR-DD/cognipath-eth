"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { LazyFloorplan } from "@/components/plan/lazy-floorplan";
import type { Inset, Layers, Live, PlanRun, PlanVenue } from "@/components/plan/types";
import { Simulation } from "@/lib/sim/engine";

const LAYERS: Layers = { agents: true, gaze: true, heat: false, signage: true, graph: false, landmarks: true, labels: false, grid: true };
const useMedia = (query: string, server: boolean) => useSyncExternalStore((change) => { const m = window.matchMedia(query); m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, () => window.matchMedia(query).matches, () => server);
const WIDE: Inset = { top: 70, right: -140, bottom: 40, left: 480 };
const NARROW: Inset = { top: 60, right: -200, bottom: 470, left: 16 };

/** The real simulation behind the headline. It starts over with another crowd when everyone is out, and rests for those who want less motion. */
export function HeroPlan({ venue, run }: { venue: PlanVenue; run: PlanRun }) {
  const wide = useMedia("(min-width: 64rem)", true);
  const calm = useMedia("(prefers-reduced-motion: reduce)", true);
  const [seed, setSeed] = useState(1);
  const simulation = useMemo(() => {
    const { widthMeters: width_meters, heightMeters: height_meters, ...plan } = venue;
    return new Simulation({ ...plan, width_meters, height_meters }, { agents: 500, mix: { commuter: 30, tourist: 50, elderly: 20 }, signs: run.signs, blocked: run.blocked, seed });
  }, [venue, run, seed]);
  const live = useMemo<Live>(() => ({ simulation, playing: !calm, speed: 1, follow: null, onDone: () => setSeed((n) => n + 1) }), [simulation, calm]);
  return <LazyFloorplan venue={venue} run={run} layers={LAYERS} inset={wide ? WIDE : NARROW} quiet live={live} label="A simulated crowd finds its way out of the concourse below Zurich main station" />;
}
