import { writeFileSync } from "node:fs";
import type { CrossCheck } from "../src/lib/sim/cross-check";
import { Simulation, type Telemetry } from "../src/lib/sim/engine";
import { PLANS } from "../src/lib/venue";

/** Ten crowds per scenario in the social force simulation, to set beside the graph model. Takes about ten minutes. */
const CROWDS = 10;
const result: CrossCheck[] = [];
for (const venue of Object.values(PLANS)) for (const s of venue.scenarios) {
  const runs = Array.from({ length: CROWDS }, (_, k): Telemetry => {
    const sim = new Simulation(venue, { agents: venue.agents, mix: venue.mix, signs: s.added_signs, blocked: s.blocked_exits, seed: 1000 + k });
    while (!sim.done) sim.step();
    return sim.telemetry();
  });
  const stat = (pick: (t: Telemetry) => number, digits: number) => {
    const list = runs.map(pick);
    const mean = list.reduce((a, b) => a + b, 0) / CROWDS;
    const sd = Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / (CROWDS - 1));
    return { mean: Number(mean.toFixed(digits)), sd: Number(sd.toFixed(digits)) };
  };
  if (runs.some((t) => t.t95 === null)) throw new Error(`${venue.code} ${s.tag}: not everyone got out`);
  const row: CrossCheck = { code: venue.code, tag: s.tag, crowds: CROWDS, t95: stat((t) => t.t95!, 1), meanEvac: stat((t) => t.meanEvac!, 1), wrong: stat((t) => t.wrongPct, 1), paused: stat((t) => t.pausedPct, 1), peak: stat((t) => t.peak, 2), load: stat((t) => t.load, 2) };
  result.push(row);
  console.log(JSON.stringify(row));
}
writeFileSync(new URL("../src/lib/sim/cross-check.json", import.meta.url), `${JSON.stringify(result, null, 1)}\n`);
