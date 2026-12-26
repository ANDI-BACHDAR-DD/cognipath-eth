import { writeFileSync } from "node:fs";
import { runCrowd, seedsFor, summarize } from "../src/lib/experiment/run";
import { PLANS } from "../src/lib/venue";

/** Ten crowds per scenario in the social force simulation, to set beside the graph model and to compare new experiments with. Takes a few minutes. */
const CROWDS = 10;
const result = Object.values(PLANS).flatMap((venue) => venue.scenarios.map((s) => {
  const setup = { agents: venue.agents, ...venue.mix, signs: s.added_signs, landmarks: [], blocked: s.blocked_exits, barred: [] };
  const metrics = summarize(seedsFor(CROWDS).map((seed) => runCrowd(venue, setup, seed)), venue.agents);
  if (metrics.t95_seconds === null) throw new Error(`${venue.code} ${s.tag}: not everyone got out`);
  console.log(venue.code, s.tag, `T95 ${metrics.t95_seconds} ± ${metrics.sd.t95_seconds} s, wrong turns ${metrics.wrong_turn_rate_pct}%`);
  return { code: venue.code, tag: s.tag, metrics };
}));
writeFileSync(new URL("../src/lib/sim/cross-check.json", import.meta.url), `${JSON.stringify(result)}\n`);
