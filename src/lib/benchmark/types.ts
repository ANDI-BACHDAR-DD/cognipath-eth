import type { ScenarioTag } from "../venue/types";

export type DensityPoint = { t: number; peak: number; evacuated_pct: number };
/** What experiment_runs.metrics_summary holds. Every number is a mean over the replications, sd is their standard deviation. */
export type MetricsSummary = {
  /** Null when 95% of the people never got out within the time limit. */
  t95_seconds: number | null;
  mean_evac_seconds: number;
  wrong_turn_rate_pct: number;
  hesitation_rate_pct: number;
  peak_density_pax_m2: number;
  mean_cognitive_load: number;
  evacuated_pct: number;
  replications: number;
  sd: { t95_seconds: number; mean_evac_seconds: number; wrong_turn_rate_pct: number; hesitation_rate_pct: number; peak_density_pax_m2: number; mean_cognitive_load: number };
  density_timeseries: DensityPoint[];
  /** The highest density on each edge of the navigation graph, by edge id. */
  edge_peaks: Record<string, number>;
  /** The share of the people who left by each exit, in percent. */
  exit_shares: Record<string, number>;
};
export type Benchmark = { tag: ScenarioTag; metrics: MetricsSummary };
