import type { MetricsSummary } from "../benchmark/types";
import type { Landmark, ScenarioTag, Sign } from "../venue/types";

/** Everything that decides how a crowd fares, apart from the seed. blocked are ids of exits, barred are ids of corridors. */
export type Setup = { agents: number; commuter: number; tourist: number; elderly: number; signs: Sign[]; landmarks: Landmark[]; blocked: string[]; barred: string[] };
/** What one crowd did. t95 is null when 95% never got out within the time limit. */
export type Replica = { seed: number; t95: number | null; mean: number; wrong: number; paused: number; peak: number; load: number; out: number };
/** The means over all crowds in the shape of every other summary, and the crowds one by one. */
export type SimSummary = Omit<MetricsSummary, "edge_peaks"> & { replicas: Replica[] };
export type Experiment = Setup & {
  id: string; name: string; tag: ScenarioTag; metrics: SimSummary;
  /** built-in ships with the app. unsaved lives in this browser tab only, because the database did not take it. */
  origin: "built-in" | "saved" | "unsaved";
};
