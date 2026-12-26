"use client";

import { LazyFloorplan } from "@/components/plan/lazy-floorplan";
import type { Inset, Layers, PlanRun, PlanVenue } from "@/components/plan/types";
import { useSyncExternalStore } from "react";

const LAYERS: Layers = { signage: true, graph: true, landmarks: true, labels: false, grid: true };
const query = "(min-width: 64rem)";
const useWide = () => useSyncExternalStore((change) => { const m = window.matchMedia(query); m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, () => window.matchMedia(query).matches, () => true);
const WIDE: Inset = { top: 70, right: -140, bottom: 40, left: 480 };
const NARROW: Inset = { top: 60, right: -200, bottom: 470, left: 16 };

export const HeroPlan = ({ venue, run }: { venue: PlanVenue; run: PlanRun }) => (
  <LazyFloorplan venue={venue} run={run} layers={LAYERS} inset={useWide() ? WIDE : NARROW} quiet label="Plan of the concourse below Zurich main station, with the area from which each sign can be read" />
);
