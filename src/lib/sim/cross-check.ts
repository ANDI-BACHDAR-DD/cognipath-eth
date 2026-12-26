import type { SimSummary } from "../experiment/types";
import type { ScenarioTag, VenueCode } from "../venue/types";
import data from "./cross-check.json";

/** The social force simulation of every scenario, run without a screen. Written by `npm run cross-check`. */
export const CROSS_CHECK = data as unknown as { code: VenueCode; tag: ScenarioTag; metrics: SimSummary }[];

export function crossCheck(code: VenueCode, tag: ScenarioTag) {
  const { metrics: m } = CROSS_CHECK.find((c) => c.code === code && c.tag === tag)!;
  return { crowds: m.replications, t95: { mean: m.t95_seconds ?? 0, sd: m.sd.t95_seconds }, wrong: { mean: m.wrong_turn_rate_pct, sd: m.sd.wrong_turn_rate_pct } };
}
