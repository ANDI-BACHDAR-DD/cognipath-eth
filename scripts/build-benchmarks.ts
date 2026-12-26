import { writeFileSync } from "node:fs";
import { replicate, summarize } from "../src/lib/benchmark/run";
import { PLANS } from "../src/lib/venue";
import { problemsOf } from "../src/lib/venue/check";

/** Runs the reference model for both venues and all scenarios. Same code, same seeds, same file: CI checks that. */
const result = Object.fromEntries(Object.values(PLANS).map((venue) => {
  const problems = problemsOf(venue);
  if (problems.length) throw new Error(`${venue.code}: ${problems.join("; ")}`);
  return [venue.code, venue.scenarios.map((s) => ({ tag: s.tag, metrics: summarize(venue, replicate(venue, s)) }))];
}));
writeFileSync(new URL("../src/lib/benchmark/benchmarks.json", import.meta.url), `${JSON.stringify(result)}\n`);
for (const [code, runs] of Object.entries(result)) for (const { tag, metrics: m } of runs) {
  console.log(code.padEnd(9), tag.padEnd(18), `T95 ${m.t95_seconds} ± ${m.sd.t95_seconds} s`, `| mean ${m.mean_evac_seconds} s | wrong turns ${m.wrong_turn_rate_pct} ± ${m.sd.wrong_turn_rate_pct}% | peak ${m.peak_density_pax_m2}/m² | load ${m.mean_cognitive_load}`);
}
