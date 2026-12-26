import { describe, expect, it } from "vitest";
import { builtInExperiments } from "@/lib/experiment/built-in";
import { tex, toCsv, toLatex } from "@/lib/experiment/export";
import { runCrowd, seedsFor, summarize, tagOf } from "@/lib/experiment/run";
import { arePaired, compare, tPoint } from "@/lib/experiment/stats";
import type { Experiment, Replica, Setup } from "@/lib/experiment/types";
import { CROSS_CHECK } from "@/lib/sim/cross-check";
import { builtInStudio } from "@/lib/studio";
import { PLANS } from "@/lib/venue";
import { VENUES } from "@/lib/venue/types";

const setup: Setup = { agents: 120, commuter: 40, tourist: 40, elderly: 20, signs: [], landmarks: [], blocked: [], barred: [] };
const replica = (seed: number, t95: number | null, change: Partial<Replica> = {}): Replica => ({ seed, t95, mean: 60, wrong: 5, paused: 10, peak: 1.5, load: 2.5, out: 100, ...change });
/** Only what the statistics look at. */
const experiment = (name: string, replicas: Replica[], change: Partial<Experiment> = {}): Experiment => {
  const crowds = replicas.map((r) => ({ replica: r, series: [{ t: 0, peak: 1, evacuated_pct: 0 }], leftBy: { x: 120 } }));
  return { ...setup, id: name, name, tag: "BASELINE", origin: "saved", metrics: summarize(crowds, 120), ...change };
};
const t95 = (a: Experiment, b: Experiment) => compare(a, b)[0]!;

describe("an experiment", () => {
  it("gives the same crowd for the same seed, and another for another", () => {
    const run = (seed: number) => runCrowd(PLANS.ZRH_HB, setup, seed);
    expect(run(1000)).toEqual(run(1000));
    expect(run(1000).replica).not.toEqual(run(1001).replica);
  });
  it("reproduces the numbers that ship with the app", () => {
    const { code, tag, metrics } = CROSS_CHECK[1]!;
    const s = PLANS[code].scenarios.find((o) => o.tag === tag)!;
    const crowd = runCrowd(PLANS[code], { agents: PLANS[code].agents, ...PLANS[code].mix, signs: s.added_signs, landmarks: [], blocked: s.blocked_exits, barred: [] }, seedsFor(1)[0]!);
    expect(crowd.replica).toEqual(metrics.replicas[0]);
  });
  it("is the mean of its crowds, and has no T95 when one crowd never got out", () => {
    const e = experiment("e", [replica(1, 100), replica(2, 104), replica(3, 108)]);
    expect(e.metrics.t95_seconds).toBe(104);
    expect(e.metrics.sd.t95_seconds).toBe(4);
    expect(experiment("e", [replica(1, 100), replica(2, null)]).metrics.t95_seconds).toBeNull();
  });
  it("counts a crowd that is out as out until the slowest one is done", () => {
    const point = (t: number, evacuated_pct: number) => ({ t, peak: 2, evacuated_pct });
    const { density_timeseries: s, exit_shares } = summarize([{ replica: replica(1, 5), series: [point(0, 0), point(5, 100)], leftBy: { x: 3, y: 1 } }, { replica: replica(2, 10), series: [point(0, 0), point(5, 50), point(10, 100)], leftBy: { x: 1, y: 3 } }], 4);
    expect(s).toEqual([{ t: 0, peak: 2, evacuated_pct: 0 }, { t: 5, peak: 2, evacuated_pct: 75 }, { t: 10, peak: 1, evacuated_pct: 100 }]);
    expect(exit_shares).toEqual({ x: 50, y: 50 });
  });
  it("is named after what is different", () => {
    const sign = PLANS.ZRH_HB.scenarios[1]!.added_signs;
    expect([tagOf(setup), tagOf({ ...setup, signs: sign }), tagOf({ ...setup, signs: sign, barred: ["c-link-west"] })]).toEqual(["BASELINE", "INTERVENTION", "EMERGENCY_CLOSURE"]);
  });
  it.each(VENUES)("is there from the start for every scenario of %s, on the same crowds", (code) => {
    const list = builtInExperiments(code, builtInStudio(code).runs);
    expect(list).toHaveLength(3);
    expect(arePaired(list[0]!, list[1]!)).toBe(true);
  });
});

describe("the comparison", () => {
  it("compares every crowd with itself when both had the same ones", () => {
    // Crowds differ by 20 s, but every one of them got about 2 s faster.
    const a = experiment("a", [replica(1, 100), replica(2, 120), replica(3, 140), replica(4, 160)]);
    const b = experiment("b", [replica(1, 98), replica(2, 119), replica(3, 137), replica(4, 158)]);
    expect(arePaired(a, b)).toBe(true);
    const { diff } = t95(a, b);
    // Differences −2, −1, −3, −2: mean −2, sd 0.8165, times 3.182 / √4.
    expect(diff!.mean).toBeCloseTo(-2, 10);
    expect(diff!.high - diff!.mean).toBeCloseTo((3.182 * 0.81649658) / 2, 5);
    expect(diff!.verdict).toBe("better");
    expect(diff!.pct).toBeCloseTo((-2 / 130) * 100, 10);
  });
  it("uses Welch's interval for different crowds, where the same gain is lost in the noise", () => {
    const a = experiment("a", [replica(1, 100), replica(2, 120), replica(3, 140), replica(4, 160)]);
    const b = experiment("b", [replica(5, 98), replica(6, 119), replica(7, 137), replica(8, 158)]);
    expect(arePaired(a, b)).toBe(false);
    const { diff } = t95(a, b);
    // Both variances near 667, 5.99 degrees of freedom, taken as 5.
    expect(diff!.high - diff!.mean).toBeCloseTo(2.571 * Math.sqrt((666.6667 + 654) / 4), 1);
    expect(diff!.verdict).toBe("unclear");
  });
  it("does not pair crowds of different people", () => {
    const list = [replica(1, 100), replica(2, 101)];
    expect(arePaired(experiment("a", list), experiment("b", list, { commuter: 50, tourist: 30 }))).toBe(false);
  });
  it("has no answer where not everyone got out", () => {
    expect(t95(experiment("a", [replica(1, null), replica(2, 90)]), experiment("b", [replica(1, 80), replica(2, 90)])).diff).toBeNull();
  });
  it("never makes an interval too narrow", () => {
    expect([tPoint(9), tPoint(9.9), tPoint(500)]).toEqual([2.262, 2.262, 2.042]);
  });
});

describe("the export", () => {
  const list = [replica(1, 100), replica(2, 104)];
  it("writes LaTeX that a name cannot break", () => {
    expect(tex("50% & {more}_\\x")).toBe("50\\% \\& \\{more\\}\\_\\textbackslash{}x");
    const table = toLatex("Zurich HB", experiment("A & B_1", list), experiment("50% more", [replica(1, 90), replica(2, 95)]));
    expect(table).toContain("``A \\& B\\_1'' (A) against ``50\\% more'' (B)");
    expect(table).toContain("$T_{95}$ (s) & $102.0 \\pm 2.8$ & $92.5 \\pm 3.5$ & $-9.5$ $[");
    expect(table.match(/\\\\$/gm)).toHaveLength(7);
    expect([...table].filter((c) => c === "{").length).toBe([...table].filter((c) => c === "}").length);
  });
  it("writes one CSV line per crowd, and no formulas", () => {
    const lines = toCsv("Zurich HB, below", [experiment('=HYPERLINK("x")', list), experiment("b", [replica(1, null), replica(2, 1)])]).trimEnd().split("\r\n");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toContain('"Zurich HB, below","\'=HYPERLINK(""x"")",BASELINE,120,40,40,20,0,0,,,1,100,60,5,10,1.5,2.5,100');
    expect(lines[3]).toContain(",1,,60,");
  });
});
