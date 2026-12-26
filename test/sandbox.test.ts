import { describe, expect, it } from "vitest";
import { instructionSlots } from "@/lib/benchmark/complexity";
import { corridorsOf, cutOff } from "@/lib/closures";
import { createRouter } from "@/lib/routes";
import { Simulation, type SimSetup } from "@/lib/sim/engine";
import { PLANS } from "@/lib/venue";
import { edges, junction, room } from "@/lib/venue/build";
import { distance } from "@/lib/venue/geometry";
import { createPlacer } from "@/lib/venue/place";
import { VENUES, type Venue } from "@/lib/venue/types";

const plans = VENUES.map((code) => PLANS[code]);
const zurich = PLANS.ZRH_HB;

/** Two ways from a to z: a staircase of three turns through junctions, and a longer one around two corners. */
const maze: Pick<Venue, "graph" | "exits" | "landmarks" | "signage" | "walls"> = {
  exits: [], landmarks: [], signage: [], walls: [],
  graph: {
    nodes: [junction("a", 0, 0, "A", 1), junction("b", 20, 0, "B", 1), junction("c", 20, 20, "C", 1), junction("d", 40, 20, "D", 1), junction("z", 40, 40, "Z", 1), junction("p", 0, 45, "P", 1), junction("b2", 30, 0, "", 1), junction("c2", 20, 30, "", 1), junction("d2", 50, 20, "", 1)],
    edges: edges([["a", "b", 4], ["b", "c", 4], ["c", "d", 4], ["d", "z", 4], ["a", "p", 4], ["p", "z", 4], ["b", "b2", 4], ["c", "c2", 4], ["d", "d2", 4]]),
  },
};

describe("the route comparator", () => {
  it("finds a short way with many turns and a longer one that is easier to describe", () => {
    const { shortest, simplest, same } = createRouter(maze).compare("a", "z")!;
    expect(same).toBe(false);
    expect(shortest.nodes.map((n) => n.id)).toEqual(["a", "b", "c", "d", "z"]);
    expect(shortest.metres).toBe(80);
    // Three turns at junctions with three branches of which one goes straight on: 5 + 3 slots each.
    expect([shortest.turns, shortest.junctions, shortest.slots]).toEqual([3, 3, 24]);
    expect(simplest.nodes.map((n) => n.id)).toEqual(["a", "p", "z"]);
    expect([simplest.turns, simplest.junctions, simplest.slots]).toEqual([1, 0, 4]);
    expect(simplest.load).toBeLessThan(shortest.load);
    expect(shortest.steps.map((s) => s.action)).toEqual(["start", "right", "left", "right", "arrive"]);
    expect(simplest.steps.map((s) => s.action)).toEqual(["start", "bend", "arrive"]);
  });
  it("takes effort out of a turn where a landmark is in view", () => {
    const landmarks = [{ id: "l", name: "Fountain", x: 21, y: 21, visual_salience: 1, structural_salience: 1 }];
    const plain = createRouter(maze).compare("a", "z")!.shortest;
    const marked = createRouter({ ...maze, landmarks }).compare("a", "z")!.shortest;
    expect(marked.slots).toBeLessThan(plain.slots);
    expect(marked.steps[2]!.landmark).toBe("Fountain");
  });
  it("knows no way without distance, to a closed exit, or through a barrier", () => {
    const router = createRouter(zurich, ["x-platform-3-4"]);
    expect(router.compare("cube", "cube")).toBeNull();
    expect(router.compare("cube", "x-platform-3-4")).toBeNull();
    const shut = createRouter(maze, [], [{ edges: ["a~b"] }]).compare("a", "z")!;
    expect(shut.same).toBe(true);
    expect(shut.shortest.nodes.map((n) => n.id)).toEqual(["a", "p", "z"]);
  });
  it.each(plans)("never lets one route beat the other at its own game in $code", (venue) => {
    const router = createRouter(venue);
    let different = 0;
    for (const a of venue.graph.nodes) for (const b of venue.graph.nodes) {
      const pair = router.compare(a.id, b.id);
      if (!pair) continue;
      if (!pair.same) different++;
      expect(pair.shortest.metres).toBeLessThanOrEqual(pair.simplest.metres + 1e-9);
      expect(pair.simplest.slots).toBeLessThanOrEqual(pair.shortest.slots + 0.02);
      for (const r of [pair.shortest, pair.simplest]) { expect(r.load).toBeGreaterThanOrEqual(0); expect(r.load).toBeLessThan(10); }
    }
    expect(different).toBeGreaterThan(50);
  });
  it("counts slots as the paper does", () => {
    const n = (id: string, x: number, y: number) => junction(id, x, y, "", 1);
    const [from, at, on, side, far] = [n("f", 0, 0), n("at", 10, 0), n("on", 20, 0), n("s", 10, 10), n("u", 10, -10)];
    expect(instructionSlots(from, at, on, [from, on, side])).toBe(1);
    expect(instructionSlots(from, at, side, [from, side])).toBe(4);
    expect(instructionSlots(from, at, side, [from, side, far])).toBe(6);
    expect(instructionSlots(from, at, side, [from, on, side, far])).toBe(9);
  });
});

describe("closures", () => {
  it("offer only barriers that reach from wall to wall and leave everyone a way out", () => {
    expect(plans.map((p) => corridorsOf(p).length)).toEqual([9, 2]);
    for (const plan of plans) for (const c of corridorsOf(plan)) {
      expect(c.edges.length).toBeGreaterThan(0);
      expect(cutOff(plan, [], [c])).toEqual([]);
      for (const end of [{ x: c.x1, y: c.y1 }, { x: c.x2, y: c.y2 }]) expect(Math.min(...plan.walls.filter((w) => w.kind === "structure").map((w) => {
        const [lx, hx, ly, hy] = [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)];
        return Math.hypot(Math.max(lx - end.x, 0, end.x - hx), Math.max(ly - end.y, 0, end.y - hy));
      }))).toBeLessThan(0.01);
    }
  });
  it("say who would be locked in", () => {
    const all = zurich.exits.map((e) => e.id);
    expect(cutOff(zurich, all, []).length).toBe(19);
    // The escalator alone is no way out for everyone.
    expect(cutOff(zurich, all.filter((id) => id !== "x-platform-3-4"), []).length).toBe(19);
    expect(cutOff(zurich, ["x-landesmuseum"], corridorsOf(zurich).filter((c) => c.id === "c-passage-landesmuseum"))).toEqual(["Passage Landesmuseum"]);
  });
});

const setup = (venue: Venue, change: Partial<SimSetup> = {}): SimSetup => ({ agents: 250, mix: venue.mix, signs: [], blocked: [], seed: 3, ...change });
const finish = (sim: Simulation, each?: () => void) => { while (!sim.done) { sim.step(); each?.(); } return sim; };

describe("a simulation with closures", () => {
  it("is the same whether an exit is closed before or at the first moment", () => {
    const before = finish(new Simulation(zurich, setup(zurich, { blocked: ["x-haupthalle"] })));
    const sim = new Simulation(zurich, setup(zurich));
    sim.close(["x-haupthalle"], []);
    expect(finish(sim).telemetry()).toEqual(before.telemetry());
  });
  it("lets nobody through a barrier, and everybody out another way", () => {
    const barrier = corridorsOf(zurich).find((c) => c.id === "c-passage-bahnhofstrasse")!;
    const sim = new Simulation(zurich, setup(zurich, { barred: [barrier.id] }));
    const north = Array.from({ length: sim.count }, (_, i) => sim.y[i]! < barrier.y1);
    let through = 0;
    finish(sim, () => { for (let i = 0; i < sim.count; i++) if (sim.present[i] && sim.x[i]! > barrier.x1 && sim.x[i]! < barrier.x2 && Math.abs(sim.y[i]! - barrier.y1) < 3 && sim.y[i]! < barrier.y1 !== north[i] && Math.abs(sim.y[i]! - barrier.y1) > 0.5) through++; });
    expect(through).toBe(0);
    expect(sim.out).toBe(sim.count);
    expect(sim.time).toBeLessThan(400);
  });
  it("makes people turn round where they see the barrier, not at the end of a dead end", () => {
    const barrier = corridorsOf(zurich).find((c) => c.id === "c-passage-bahnhofstrasse")!;
    const time = (barred: string[]) => { const sim = finish(new Simulation(zurich, setup(zurich, { agents: 500, barred }))); return sim.telemetry().t95!; };
    expect(time([barrier.id])).toBeLessThan(time([]) * 1.4);
  }, 40_000);
  it("closes a door in the middle of a run: nobody leaves there any more, and people learn it by seeing it", () => {
    const venue = PLANS.YIA_TERM;
    const sim = new Simulation(venue, setup(venue));
    while (sim.time < 40) sim.step();
    const before = sim.leftBy["x-door-2"]!;
    const wrong = sim.telemetry().wrongPct;
    expect(before).toBeGreaterThan(0);
    sim.close(["x-door-2"], []);
    finish(sim);
    expect(sim.leftBy["x-door-2"]).toBe(before);
    expect(sim.telemetry().wrongPct).toBeGreaterThan(wrong);
    expect(sim.out).toBe(sim.count);
  });
  it("opens it again, and people who come by use it", () => {
    const venue = PLANS.YIA_TERM;
    const sim = new Simulation(venue, setup(venue, { blocked: ["x-door-2", "x-door-3"], barred: ["c-security-domestic~airside-2"] }));
    while (sim.time < 30) sim.step();
    expect(sim.leftBy["x-door-2"]).toBe(0);
    sim.close([], []);
    expect(finish(sim).leftBy["x-door-2"]).toBeGreaterThan(0);
    expect(sim.out).toBe(sim.count);
  });
  it.each(plans)("empties $code with any one corridor barred", (venue) => {
    for (const c of corridorsOf(venue)) {
      const sim = finish(new Simulation(venue, setup(venue, { agents: 120, barred: [c.id] })));
      expect([c.id, sim.out]).toEqual([c.id, 120]);
    }
  });
});

describe("placing", () => {
  it.each(plans)("snaps to junctions and refuses walls and the outside in $code", (venue) => {
    const place = createPlacer(venue);
    const node = venue.graph.nodes.find((n) => n.kind === "junction")!;
    expect(place({ x: node.x + 1, y: node.y - 1 })).toMatchObject({ x: node.x, y: node.y, node, ok: true });
    expect(place({ x: 0.5, y: 0.5 }).ok).toBe(false);
    const pillar = venue.walls.find((w) => w.kind === "pillar" && venue.graph.nodes.every((n) => distance(n, { x: w.x1, y: w.y1 }) > 4))!;
    expect(place({ x: pillar.x1, y: pillar.y1 }).ok).toBe(false);
  });
  it("works anywhere else on the floor", () => {
    expect(createPlacer({ ...maze, width_meters: 60, height_meters: 60, spaces: [{ id: "h", label: "", kind: "hall", x: -0.01, y: -0.01, w: 60, h: 60 }], walls: room(0, 0, 60, 60), graph: { nodes: [junction("m", 30, 30, "", 1)], edges: [] } })({ x: 10.04, y: 12 })).toEqual({ x: 10, y: 12, node: null, ok: true });
  });
});
