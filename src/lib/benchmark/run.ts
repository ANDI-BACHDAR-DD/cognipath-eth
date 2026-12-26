import type { Scenario, Venue } from "../venue/types";
import { prepare, simulate, type Outcome } from "./model";
import type { MetricsSummary } from "./types";

export const REPLICATIONS = 30;
const round = (n: number, digits: number) => Number(n.toFixed(digits));
const mean = (list: readonly number[]) => list.reduce((s, n) => s + n, 0) / list.length;
const sd = (list: readonly number[]) => { const m = mean(list); return Math.sqrt(list.reduce((s, n) => s + (n - m) ** 2, 0) / Math.max(1, list.length - 1)); };

/** The same seeds for every scenario of a venue, so that differences come from the scenario and not from the crowd. */
export const replicate = (venue: Venue, scenario: Scenario, replications = REPLICATIONS): Outcome[] => {
  const prepared = prepare(venue, scenario);
  return Array.from({ length: replications }, (_, i) => simulate(venue, prepared, 1000 + i));
};

export function summarize(venue: Venue, runs: readonly Outcome[]): MetricsSummary {
  const of = (pick: (o: Outcome) => number) => runs.map(pick);
  const t95 = runs.map((r) => r.t95);
  const complete = t95.filter((t): t is number => t !== null);
  const length = Math.max(...runs.map((r) => r.series.length));
  const values = { wrong: of((r) => r.wrongPct), pause: of((r) => r.hesitationPct), peak: of((r) => r.peak), load: of((r) => r.load), evac: of((r) => r.meanEvac) };
  return {
    // A mean over only the replications that finished would look better than it was.
    t95_seconds: complete.length === runs.length ? round(mean(complete), 1) : null,
    mean_evac_seconds: round(mean(values.evac), 1), wrong_turn_rate_pct: round(mean(values.wrong), 1), hesitation_rate_pct: round(mean(values.pause), 1),
    peak_density_pax_m2: round(mean(values.peak), 2), mean_cognitive_load: round(mean(values.load), 2), evacuated_pct: round(mean(of((r) => r.evacuatedPct)), 1), replications: runs.length,
    sd: { t95_seconds: round(complete.length ? sd(complete) : 0, 1), mean_evac_seconds: round(sd(values.evac), 1), wrong_turn_rate_pct: round(sd(values.wrong), 1), hesitation_rate_pct: round(sd(values.pause), 1), peak_density_pax_m2: round(sd(values.peak), 2), mean_cognitive_load: round(sd(values.load), 2) },
    density_timeseries: Array.from({ length }, (_, i) => {
      const at = runs.map((r) => r.series[i] ?? { t: 0, peak: 0, evacuated_pct: r.evacuatedPct });
      return { t: i * 5, peak: round(mean(at.map((s) => s.peak)), 2), evacuated_pct: round(mean(at.map((s) => s.evacuated_pct)), 1) };
    }),
    edge_peaks: Object.fromEntries(venue.graph.edges.map((e, i) => [e.id, round(mean(of((r) => r.edgePeaks[i]!)), 2)])),
    exit_shares: Object.fromEntries(venue.exits.map((e) => [e.id, round(mean(of((r) => r.exits[e.id] ?? 0)), 1)])),
  };
}
