import type { DensityPoint } from "../benchmark/types";
import { Simulation, type SimVenue } from "../sim/engine";
import type { ScenarioTag } from "../venue/types";
import type { Replica, Setup, SimSummary } from "./types";

/** The same crowds for every experiment, so that two of them differ in the building and not in who happened to be there. */
export const seedsFor = (crowds: number) => Array.from({ length: crowds }, (_, k) => 1000 + k);
export const CROWDS = [5, 10, 20] as const;

export type Crowd = { replica: Replica; series: DensityPoint[]; leftBy: Record<string, number> };
const round = (n: number, digits: number) => Number(n.toFixed(digits));

/** One crowd from the alarm to the last person, without a screen. Closures stand from the first moment. */
export function runCrowd(venue: SimVenue, setup: Setup, seed: number): Crowd {
  const { agents, commuter, tourist, elderly, signs, landmarks, blocked, barred } = setup;
  const sim = new Simulation({ ...venue, landmarks: [...venue.landmarks, ...landmarks] }, { agents, mix: { commuter, tourist, elderly }, signs, blocked, barred, seed });
  while (!sim.done) sim.step();
  const t = sim.telemetry();
  return {
    replica: { seed, t95: t.t95 === null ? null : round(t.t95, 2), mean: round(t.meanEvac ?? sim.time, 2), wrong: round(t.wrongPct, 2), paused: round(t.pausedPct, 2), peak: round(t.peak, 3), load: round(t.load, 3), out: round(t.outPct, 2) },
    series: sim.series, leftBy: sim.leftBy,
  };
}

export const meanOf = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;
export const sdOf = (list: readonly number[]) => { const m = meanOf(list); return list.length < 2 ? 0 : Math.sqrt(list.reduce((a, b) => a + (b - m) ** 2, 0) / (list.length - 1)); };

export function summarize(crowds: readonly Crowd[], agents: number): SimSummary {
  const replicas = crowds.map((c) => c.replica).sort((a, b) => a.seed - b.seed);
  const pick = (key: Exclude<keyof Replica, "seed" | "t95">) => replicas.map((r) => r[key]);
  // If one crowd never got out, a mean over the others would make the plan look better than it is.
  const t95 = replicas.every((r) => r.t95 !== null) ? replicas.map((r) => r.t95!) : null;
  const length = Math.max(...crowds.map((c) => c.series.length));
  return {
    t95_seconds: t95 && round(meanOf(t95), 2), mean_evac_seconds: round(meanOf(pick("mean")), 2), wrong_turn_rate_pct: round(meanOf(pick("wrong")), 2), hesitation_rate_pct: round(meanOf(pick("paused")), 2),
    peak_density_pax_m2: round(meanOf(pick("peak")), 3), mean_cognitive_load: round(meanOf(pick("load")), 3), evacuated_pct: round(meanOf(pick("out")), 2), replications: replicas.length,
    sd: { t95_seconds: t95 ? round(sdOf(t95), 2) : 0, mean_evac_seconds: round(sdOf(pick("mean")), 2), wrong_turn_rate_pct: round(sdOf(pick("wrong")), 2), hesitation_rate_pct: round(sdOf(pick("paused")), 2), peak_density_pax_m2: round(sdOf(pick("peak")), 3), mean_cognitive_load: round(sdOf(pick("load")), 3) },
    // A crowd that is out stays out: it counts as empty until the slowest one is done.
    density_timeseries: Array.from({ length }, (_, k) => ({ t: k * 5, peak: round(meanOf(crowds.map((c) => c.series[k]?.peak ?? 0)), 2), evacuated_pct: round(meanOf(crowds.map((c) => c.series[k]?.evacuated_pct ?? c.replica.out)), 2) })),
    exit_shares: Object.fromEntries(Object.keys(crowds[0]!.leftBy).map((id) => [id, round((100 * meanOf(crowds.map((c) => c.leftBy[id] ?? 0))) / agents, 2)])),
    replicas,
  };
}

export const tagOf = (s: Pick<Setup, "signs" | "landmarks" | "blocked" | "barred">): ScenarioTag => (s.blocked.length + s.barred.length ? "EMERGENCY_CLOSURE" : s.signs.length + s.landmarks.length ? "INTERVENTION" : "BASELINE");
