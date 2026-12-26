import type { Simulation, Telemetry, Portrait } from "@/lib/sim/engine";
import type { StudioRun, StudioVenue } from "@/lib/studio";

export type PlanVenue = Pick<StudioVenue, "widthMeters" | "heightMeters" | "walls" | "spaces" | "exits" | "landmarks" | "signage" | "graph">;
export type PlanRun = Pick<StudioRun, "signs" | "blocked"> & { edgePeaks?: Record<string, number> };
export type Layers = { agents: boolean; gaze: boolean; heat: boolean; signage: boolean; graph: boolean; landmarks: boolean; labels: boolean; grid: boolean };
export type Selection = { kind: "exit" | "sign" | "landmark"; id: string };
/** Pixels at each side that panels cover. The plan is fitted into what is left. */
export type Inset = { top: number; right: number; bottom: number; left: number };

/** What the panels show of a running simulation. Sent ten times a second, not sixty. */
export type Report = { telemetry: Telemetry; portrait: Portrait | null; series: Simulation["series"]; leftBy: Record<string, number>; readers: number[] };
export type Live = {
  simulation: Simulation; playing: boolean; speed: number; follow: number | null;
  onReport?: (report: Report) => void; onFollow?: (person: number | null) => void; onDone?: () => void;
};
