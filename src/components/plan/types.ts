import type { StudioRun, StudioVenue } from "@/lib/studio";

export type PlanVenue = Pick<StudioVenue, "widthMeters" | "heightMeters" | "walls" | "spaces" | "exits" | "landmarks" | "signage" | "graph">;
export type PlanRun = Pick<StudioRun, "signs" | "blocked"> & { edgePeaks?: Record<string, number> };
export type Layers = { signage: boolean; graph: boolean; landmarks: boolean; labels: boolean; grid: boolean };
export type Selection = { kind: "exit" | "sign" | "landmark"; id: string };
/** Pixels at each side that panels cover. The plan is fitted into what is left. */
export type Inset = { top: number; right: number; bottom: number; left: number };
