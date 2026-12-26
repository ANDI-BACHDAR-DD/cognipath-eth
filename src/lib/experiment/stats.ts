import { meanOf, sdOf } from "./run";
import type { Experiment, Replica } from "./types";

/** Two-sided 95% points of Student's t for 1 to 30 degrees of freedom. */
const T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
/** Fractions of a degree are dropped and everything above 30 counts as 30, which makes the interval a little wider and never narrower. */
export const tPoint = (df: number) => T95[Math.max(1, Math.min(30, Math.floor(df))) - 1]!;

export type Measure = { key: Exclude<keyof Replica, "seed" | "out">; name: string; unit: string; digits: number };
/** Less is better for every one of them. */
export const MEASURES: readonly Measure[] = [
  { key: "t95", name: "Time until 95% are out", unit: "s", digits: 1 },
  { key: "mean", name: "Mean time to get out", unit: "s", digits: 1 },
  { key: "wrong", name: "People who took a wrong turn", unit: "%", digits: 1 },
  { key: "paused", name: "People who stopped to look", unit: "%", digits: 1 },
  { key: "peak", name: "Peak density", unit: "/m²", digits: 2 },
  { key: "load", name: "Cognitive load per decision", unit: "of 10", digits: 2 },
];
export type Stat = { mean: number; sd: number };
export type Difference = Measure & {
  a: Stat | null; b: Stat | null;
  /** B minus A with its 95% confidence interval, and as a share of A. Null when one side has no number. */
  diff: { mean: number; low: number; high: number; pct: number | null; verdict: "better" | "worse" | "unclear" } | null;
};

/** Whether both were measured on the same crowds. Then each crowd is compared with itself, which takes out the luck of the draw. */
export function arePaired(a: Experiment, b: Experiment) {
  const seeds = (e: Experiment) => e.metrics.replicas.map((r) => r.seed).join();
  return a.agents === b.agents && a.commuter === b.commuter && a.tourist === b.tourist && seeds(a) === seeds(b);
}

export function compare(a: Experiment, b: Experiment): Difference[] {
  const paired = arePaired(a, b);
  return MEASURES.map((m) => {
    const values = (e: Experiment) => { const list = e.metrics.replicas.map((r) => r[m.key]); return list.length && list.every((v): v is number => v !== null) ? list : null; };
    const [x, y] = [values(a), values(b)];
    const stat = (v: number[] | null) => v && { mean: meanOf(v), sd: sdOf(v) };
    const [sa, sb] = [stat(x), stat(y)];
    if (!x || !y || !sa || !sb || x.length < 2 || y.length < 2) return { ...m, a: sa, b: sb, diff: null };
    const mean = sb.mean - sa.mean;
    let half: number;
    if (paired) half = (tPoint(x.length - 1) * sdOf(y.map((v, i) => v - x[i]!))) / Math.sqrt(x.length);
    else {
      // Welch: different crowds, possibly with different spread.
      const [va, vb] = [sa.sd ** 2 / x.length, sb.sd ** 2 / y.length];
      const df = va + vb ? (va + vb) ** 2 / (va ** 2 / (x.length - 1) + vb ** 2 / (y.length - 1)) : 1;
      half = va + vb ? tPoint(df) * Math.sqrt(va + vb) : 0;
    }
    const [low, high] = [mean - half, mean + half];
    return { ...m, a: sa, b: sb, diff: { mean, low, high, pct: sa.mean ? (100 * mean) / sa.mean : null, verdict: high < 0 ? "better" : low > 0 ? "worse" : "unclear" } };
  });
}
