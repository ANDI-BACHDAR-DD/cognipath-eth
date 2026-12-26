import { describe, expect, it } from "vitest";
import { BENCHMARKS } from "@/lib/benchmark";
import { instructionSlots } from "@/lib/benchmark/complexity";
import { ASSUMPTIONS, prepare, simulate, walkingSpeed } from "@/lib/benchmark/model";
import { REPLICATIONS, replicate, summarize } from "@/lib/benchmark/run";
import { PLANS } from "@/lib/venue";
import { block, edges, exitNodes, junction, room } from "@/lib/venue/build";
import { VENUES, type Exit, type Scenario, type Venue } from "@/lib/venue/types";

const node = (id: string, x: number, y: number) => junction(id, x, y, id, 1);

describe("instruction complexity", () => {
  // Duckham and Kulik (2003), section 3: straight on 1, bend 4, T-junction 6, any other junction 5 + degree.
  const [west, centre, east, north, south] = [node("w", -9, 0), node("c", 0, 0), node("e", 9, 0), node("n", 0, -9), node("s", 0, 9)];
  it("uses the weights of the paper", () => {
    expect(instructionSlots(west, centre, east, [west, east, north, south])).toBe(1);
    expect(instructionSlots(west, centre, north, [west, north])).toBe(4);
    expect(instructionSlots(west, centre, north, [west, north, south])).toBe(6);
    expect(instructionSlots(west, centre, north, [west, north, east])).toBe(8);
    expect(instructionSlots(west, centre, north, [west, east, north, south])).toBe(9);
  });
});

describe("walking", () => {
  it("follows Weidmann's relation", () => {
    expect(walkingSpeed(1.34, 0)).toBe(1.34);
    expect(walkingSpeed(1.34, 1)).toBeCloseTo(1.34 * (1 - Math.exp(-1.913 * (1 - 1 / 5.4))), 6);
    expect(walkingSpeed(1.34, 6)).toBe(ASSUMPTIONS.crawl);
    for (let d = 0.2; d < 6; d += 0.2) expect(walkingSpeed(1.34, d + 0.2)).toBeLessThanOrEqual(walkingSpeed(1.34, d));
  });
});

/** One corridor of 40 m with a door at its end, and a side room that leads nowhere. */
function corridor(change: Partial<Venue> = {}): Venue {
  const exits: Exit[] = [{ id: "door", label: "Door", x: 50, y: 5, width: 2, is_blocked: false, kind: "street", outward_deg: 0 }];
  return {
    code: "ZRH_HB", name: "Corridor", place: "Test", width_meters: 50, height_meters: 30, spaces: [], landmarks: [], signage: [], scenarios: [], exits,
    walls: [...room(0, 0, 50, 10, { e: [[4, 6]], s: [[20, 30]] }), ...room(20, 10, 10, 20, { n: false }), ...block(5, 1, 1, 1)],
    graph: { nodes: [junction("start", 10, 5, "Start", 1), junction("side", 25, 5, "Side", 0), junction("room", 25, 25, "Room", 0), ...exitNodes(exits)], edges: edges([["start", "side", 8], ["side", "room", 8], ["side", "door", 8]]) },
    agents: 200, mix: { commuter: 100, tourist: 0, elderly: 0 }, ...change,
  };
}
const nothing: Scenario = { tag: "BASELINE", name: "", description: "", added_signs: [], blocked_exits: [] };
const once = (venue: Venue, scenario = nothing, seed = 1) => simulate(venue, prepare(venue, scenario), seed);

describe("the reference model", () => {
  it("lets nobody through a door faster than the door allows", () => {
    const run = once(corridor());
    expect(run.evacuatedPct).toBe(100);
    // 95% of 200 people through 2 m at 1.3 per second and metre.
    expect(run.t95!).toBeGreaterThan(189 / (2 * ASSUMPTIONS.doorFlow));
    const leaving = run.series.map((s) => (s.evacuated_pct / 100) * 200);
    for (let i = 1; i < leaving.length; i++) expect(leaving[i]! - leaving[i - 1]!).toBeLessThanOrEqual(ASSUMPTIONS.sample * 2 * ASSUMPTIONS.doorFlow + 1.001);
  });

  it("builds a jam in front of a narrow door, but never tighter than a crush", () => {
    const run = once(corridor({ agents: 280 }));
    expect(run.evacuatedPct).toBe(100);
    expect(run.peak).toBeGreaterThan(3);
    expect(run.peak).toBeLessThan(ASSUMPTIONS.crush + 0.1);
  });

  it("sends people who know the building nowhere wrong, and strangers without signs into the side room", () => {
    // The door is moved further away than anyone recognises an exit.
    const plan = corridor();
    expect(60 - 25).toBeGreaterThan(ASSUMPTIONS.exitSight);
    const long = { ...plan, exits: [{ ...plan.exits[0]!, x: 60 }], graph: { ...plan.graph, nodes: plan.graph.nodes.map((n) => (n.id === "door" ? { ...n, x: 60 } : n)) }, walls: [] };
    expect(once(long).wrongPct).toBe(0);
    const strangers = { ...long, mix: { commuter: 0, tourist: 100, elderly: 0 } };
    expect(once(strangers).wrongPct).toBeGreaterThan(15);
    const signed = { ...strangers, signage: [{ id: "s", label: "Exit", target_exit_id: "door", x: 30, y: 5, angle_deg: 180, range_m: 25 }] };
    expect(once(signed).wrongPct).toBe(0);
    expect(once(signed).meanEvac).toBeLessThan(once(strangers).meanEvac);
  });

  it("does not call it a wrong turn when someone who knows the building prefers another exit", () => {
    for (const code of VENUES) for (const mix of [{ commuter: 100, tourist: 0, elderly: 0 }, { commuter: 0, tourist: 0, elderly: 100 }]) {
      expect(once({ ...PLANS[code], mix }, PLANS[code].scenarios[0]).wrongPct).toBe(0);
    }
    expect(once({ ...PLANS.ZRH_HB, mix: { commuter: 100, tourist: 0, elderly: 0 } }, PLANS.ZRH_HB.scenarios[2]).wrongPct).toBeGreaterThan(5);
  });

  it("does not read the back of a sign, nor one behind a wall", () => {
    const sign = { id: "s", label: "Exit", target_exit_id: "door", x: 30, y: 5, angle_deg: 180, range_m: 25 };
    const readers = (s: typeof sign, walls = corridor().walls) => prepare(corridor({ signage: [s], walls }), nothing).readable.map((r) => r.length);
    expect(readers(sign)).toEqual([1, 1, 0, 0]);
    expect(readers({ ...sign, angle_deg: 0 })).toEqual([0, 0, 0, 1]);
    expect(readers(sign, [...corridor().walls, { x1: 28, y1: 0, x2: 28, y2: 10, thickness: 0.2, kind: "partition" }])).toEqual([0, 0, 0, 0]);
  });

  it("keeps everyone inside when the only door is shut", () => {
    const run = once(corridor(), { ...nothing, blocked_exits: ["door"] });
    expect(run).toMatchObject({ t95: null, evacuatedPct: 0 });
  });

  it("gives the same crowd for the same seed", () => {
    expect(once(PLANS.ZRH_HB, PLANS.ZRH_HB.scenarios[0], 7)).toEqual(once(PLANS.ZRH_HB, PLANS.ZRH_HB.scenarios[0], 7));
    expect(once(PLANS.ZRH_HB, PLANS.ZRH_HB.scenarios[0], 8).meanEvac).not.toBe(once(PLANS.ZRH_HB, PLANS.ZRH_HB.scenarios[0], 7).meanEvac);
  });
});

describe.each(VENUES)("the stored benchmarks of %s", (code) => {
  const venue = PLANS[code];
  it("are what the model gives today", () => {
    for (const scenario of venue.scenarios) {
      expect(BENCHMARKS[code].find((b) => b.tag === scenario.tag)!.metrics, scenario.tag).toEqual(summarize(venue, replicate(venue, scenario)));
    }
  });
  it("are complete and consistent", () => {
    for (const { metrics: m, tag } of BENCHMARKS[code]) {
      expect(m.replications).toBe(REPLICATIONS);
      expect(m.evacuated_pct).toBe(100);
      expect(m.t95_seconds!).toBeGreaterThan(m.mean_evac_seconds);
      expect(Object.keys(m.edge_peaks)).toHaveLength(venue.graph.edges.length);
      expect(Object.values(m.exit_shares).reduce((s, n) => s + n, 0)).toBeCloseTo(100, 0);
      for (const id of venue.scenarios.find((s) => s.tag === tag)!.blocked_exits) expect(m.exit_shares[id]).toBe(0);
      const out = m.density_timeseries.map((p) => p.evacuated_pct);
      expect(out).toEqual([...out].sort((a, b) => a - b));
    }
  });
});
