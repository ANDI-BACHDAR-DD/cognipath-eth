import type { MetricsSummary } from "@/lib/benchmark/types";

export type MetricKey = "t95_seconds" | "mean_evac_seconds" | "wrong_turn_rate_pct" | "hesitation_rate_pct" | "peak_density_pax_m2" | "mean_cognitive_load";
export type Change = { delta: number; verdict: "better" | "worse" | "unclear" };

/** Lower is better for every metric here. A change counts only when it exceeds two standard errors of the difference. */
export function compare(key: MetricKey, now: MetricsSummary, base: MetricsSummary): Change | null {
  const [a, b] = [now[key], base[key]];
  if (a === null || b === null) return null;
  const delta = a - b;
  const error = Math.sqrt(now.sd[key] ** 2 / now.replications + base.sd[key] ** 2 / base.replications);
  return { delta, verdict: Math.abs(delta) <= 2 * error || Math.abs(delta) < 0.005 ? "unclear" : delta < 0 ? "better" : "worse" };
}
