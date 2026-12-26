import { describe, expect, it } from "vitest";
import { FORCE, SIM } from "@/lib/sim/constants";
import { DensityMap } from "@/lib/sim/density";
import { Simulation, type SimSetup, type SimVenue } from "@/lib/sim/engine";
import { NavField } from "@/lib/sim/field";
import { attention, contactForce } from "@/lib/sim/forces";
import { SpatialHash } from "@/lib/sim/hash";
import { randomFrom } from "@/lib/benchmark/model";
import { PLANS } from "@/lib/venue";
import { edges, exitNodes, junction, room } from "@/lib/venue/build";
import { VENUES, type Exit, type Mix, type Sign, type Wall } from "@/lib/venue/types";

const KNOW: Mix = { commuter: 100, tourist: 0, elderly: 0 };
const VISIT: Mix = { commuter: 0, tourist: 100, elderly: 0 };
const SLOW: Mix = { commuter: 0, tourist: 0, elderly: 100 };
const setup = (change: Partial<SimSetup> = {}): SimSetup => ({ agents: 1, mix: KNOW, signs: [], blocked: [], seed: 1, ...change });
const exit = (id: string, x: number, y: number, width: number, outward_deg: number): Exit => ({ id, label: id, x, y, width, is_blocked: false, kind: "street", outward_deg });

/** An empty hall with one door in the east. */
function hall(length: number, depth: number, door: number): SimVenue {
  const exits = [exit("door", length, depth / 2, door, 0)];
  return {
    width_meters: length + 2, height_meters: depth, spaces: [{ id: "hall", label: "", kind: "hall", x: 0, y: 0, w: length, h: depth }], walls: room(0, 0, length, depth, { e: [[depth / 2 - door / 2, depth / 2 + door / 2]] }), exits, landmarks: [], signage: [],
    graph: { nodes: [junction("west", length / 4, depth / 2, "", 1), junction("east", length * 0.75, depth / 2, "", 0), ...exitNodes(exits)], edges: edges([["west", "east", depth * 0.8], ["east", "door", depth * 0.8]]) },
  };
}
const run = (sim: Simulation, until: number = SIM.limit) => { while (!sim.done && sim.time < until) sim.step(); return sim; };

describe("social forces", () => {
  const out = { x: 0, y: 0 };
  it("push apart with A exp((r − d)/B), along the line between two people", () => {
    contactForce(0.8, 0.6, 1, 0, 0, 0, 1, out);
    expect(out.x).toBeCloseTo(FORCE.repulsion * Math.exp(-0.2 / FORCE.range), 6);
    expect(out.y).toBe(0);
    contactForce(0.8, 0.6, 0, -1, 0, 0, 1, out);
    expect(out.y).toBeLessThan(0);
  });
  it("add body force and friction only when bodies touch", () => {
    contactForce(0.61, 0.6, 1, 0, 0, 1, 1, out);
    expect(out.y).toBe(0);
    contactForce(0.55, 0.6, 1, 0, 0, 1, 1, out);
    expect(out.x).toBeCloseTo(FORCE.repulsion * Math.exp(0.05 / FORCE.range) + FORCE.body * 0.05, 3);
    // The other slides past to the south and drags along.
    expect(out.y).toBeCloseTo(SIM.mostFriction, 6);
  });
  it("weigh what is ahead more than what is behind", () => {
    expect([attention(1), attention(0), attention(-1)]).toEqual([1, 0.75, 0.5]);
  });
});

describe("the spatial hash", () => {
  it("finds exactly the neighbours that comparing everyone with everyone finds", () => {
    const random = randomFrom(5);
    const n = 600;
    const x = Float64Array.from({ length: n }, () => random() * 60);
    const y = Float64Array.from({ length: n }, () => random() * 40);
    const present = Uint8Array.from({ length: n }, () => (random() < 0.9 ? 1 : 0));
    const hash = new SpatialHash(60, 40, 2, n);
    hash.rebuild(x, y, present);
    let candidates = 0;
    for (let i = 0; i < n; i++) {
      const near = (j: number) => Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!) < 2;
      const found: number[] = [];
      hash.around(x[i]!, y[i]!, (j) => { candidates++; if (near(j)) found.push(j); });
      expect(found.sort((a, b) => a - b)).toEqual([...x.keys()].filter((j) => present[j] && near(j)));
    }
    // Nine cells of 4 m² hold about 8 people at this density, not 600.
    expect(candidates / n).toBeLessThan(15);
  });
});

describe("density", () => {
  it("counts every person once, spread over the kernel", () => {
    const map = new DensityMap(30, 30, 0.25);
    map.update(Float64Array.of(10, 10.4, 20), Float64Array.of(10, 10, 20), Uint8Array.of(1, 1, 1));
    expect(map.values.reduce((s, v) => s + v, 0) * 0.25 ** 2).toBeCloseTo(3, 1);
    expect(map.at(20, 20)).toBeCloseTo(1 / Math.PI, 1);
    expect(map.peak).toBeGreaterThan(map.at(20, 20));
  });
  it("shows a crowd of two per square metre as two", () => {
    const at = Array.from({ length: 400 }, (_, i) => [5 + (i % 20) / Math.SQRT2, 5 + Math.floor(i / 20) / Math.SQRT2] as const);
    const map = new DensityMap(30, 30);
    map.update(Float64Array.from(at, (p) => p[0]), Float64Array.from(at, (p) => p[1]), new Uint8Array(400).fill(1));
    expect(map.at(12, 12)).toBeCloseTo(2, 1);
  });
});

describe("the way around obstacles", () => {
  const wall: Wall = { x1: 10, y1: 0, x2: 10, y2: 15, thickness: 0.2, kind: "structure" };
  const nav = new NavField(20, 20, [{ id: "a", label: "", kind: "hall", x: 0, y: 0, w: 20, h: 20 }], [...room(0, 0, 20, 20), wall], { x: 5, y: 5 });
  const field = nav.toPoint({ x: 15, y: 5 });
  it("measures the walk, not the straight line", () => {
    expect(nav.distance(field, 15.2, 10.2)).toBeCloseTo(5.2 - 0.8, 0);
    const around = 2 * Math.hypot(5, 10.4);
    expect(nav.distance(field, 5.2, 5.2)).toBeGreaterThan(around - 2);
    expect(nav.distance(field, 5.2, 5.2)).toBeLessThan(around + 1.5);
  });
  it("points along it", () => {
    const out = { x: 0, y: 0 };
    nav.direction(field, 5, 5, out);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
    expect(out.y).toBeGreaterThan(0.7);
    nav.direction(field, 15, 12, out);
    expect(out.y).toBeLessThan(-0.95);
  });
  it("keeps people out of closed blocks", () => {
    const plan = PLANS.ZRH_HB;
    const real = new NavField(plan.width_meters, plan.height_meters, plan.spaces, plan.walls, plan.graph.nodes[0]!);
    expect(real.isFree(62, 57)).toBe(false);
    expect(real.isFree(83, 57)).toBe(false);
    expect(real.isFree(91, 57)).toBe(true);
  });
});

describe("walking", () => {
  it("reaches the free speed and holds it", () => {
    for (const mix of [KNOW, SLOW]) {
      const sim = new Simulation(hall(90, 10, 6), setup({ mix }));
      run(sim, 45);
      const speed = Math.hypot(sim.vx[0]!, sim.vy[0]!);
      const free = mix === KNOW ? 1.45 : 0.85;
      expect(speed).toBeGreaterThan(free * 0.84);
      expect(speed).toBeLessThan(free * 1.16);
    }
  });
  it("queues at a door, at a flow that has been measured in reality", () => {
    const sim = new Simulation(hall(30, 20, 3), setup({ agents: 300 }));
    const left: number[] = [];
    while (!sim.done && sim.time < 300) { sim.step(); while (left.length < sim.out) left.push(sim.time); }
    expect(sim.out).toBe(300);
    const flow = 140 / (left[199]! - left[59]!) / 3;
    expect(flow).toBeGreaterThan(0.9);
    expect(flow).toBeLessThan(1.9);
    expect(sim.peak).toBeGreaterThan(2);
  });
});

describe("seeing and deciding", () => {
  /** A hall with a door in the east that is too far to be recognised, and a dead end in the west. */
  const long = hall(80, 12, 6);
  const sign = (change: Partial<Sign> = {}): Sign => ({ id: "s", label: "Exit", target_exit_id: "door", x: 45, y: 6, angle_deg: 180, range_m: 40, ...change });

  it("lets a visitor read a sign from its front, not from behind", () => {
    const readers = (s: Sign) => run(new Simulation(long, setup({ agents: 60, mix: VISIT, signs: [s] })), 34).readers[0]!;
    expect(readers(sign())).toBe(60);
    expect(readers(sign({ angle_deg: 0, x: 70 }))).toBe(0);
  });
  it("puts what was read into a working memory of four", () => {
    const signs = Array.from({ length: 6 }, (_, i) => sign({ id: `s${i}`, label: `Sign ${i}`, x: 40 + i * 4 }));
    const sim = run(new Simulation(long, setup({ mix: VISIT, signs })), 50);
    const { memory, target } = sim.portrait(0);
    expect(memory).toHaveLength(4);
    expect(new Set(memory.map((m) => m.id)).size).toBe(4);
    expect(target).toBe("door");
  });
  it("makes visitors stop and look around where nothing helps, and nobody who knows the building", () => {
    const venue = PLANS.ZRH_HB;
    const paused = (mix: Mix) => run(new Simulation(venue, setup({ agents: 200, mix })), 60).telemetry().pausedPct;
    expect(paused(KNOW)).toBe(0);
    expect(paused(VISIT)).toBeGreaterThan(5);
  });
  it("tells nobody that an exit is closed, but lets people see it, and nobody leaves there", () => {
    const venue = PLANS.ZRH_HB;
    const sim = new Simulation(venue, setup({ agents: 300, blocked: ["x-platform-3-4"] }));
    run(sim);
    expect(sim.out).toBe(300);
    expect(sim.leftBy["x-platform-3-4"]).toBe(0);
    expect(sim.telemetry().wrongPct).toBeGreaterThan(5);
    expect(Array.from({ length: 300 }, (_, i) => sim.portrait(i)).some((p) => p.knowsClosed.includes("Platforms 3–4"))).toBe(true);
  });
  it("keeps people with reduced mobility off escalators", () => {
    const sim = run(new Simulation(PLANS.ZRH_HB, setup({ agents: 200, mix: SLOW })));
    expect(sim.leftBy["x-platform-3-4"]).toBe(0);
    expect(sim.out).toBe(200);
  });
});

describe.each(VENUES)("a whole evacuation of %s", (code) => {
  const venue = PLANS[code];
  const make = (seed: number) => new Simulation(venue, setup({ agents: 400, mix: venue.mix, seed }));
  it("gets everyone out, through the exits and not through walls", () => {
    const sim = make(3);
    const inside = (x: number, y: number) => venue.spaces.some((s) => x > s.x - 0.1 && x < s.x + s.w + 0.1 && y > s.y - 0.1 && y < s.y + s.h + 0.1);
    let astray = 0;
    for (let k = 0; !sim.done; k++) {
      sim.step();
      if (k % 50 === 0) for (let i = 0; i < sim.count; i++) if (sim.present[i] && !inside(sim.x[i]!, sim.y[i]!)) astray++;
    }
    expect(astray).toBe(0);
    expect(sim.out).toBe(400);
    expect(Object.values(sim.leftBy).reduce((s, n) => s + n, 0)).toBe(400);
    const t = sim.telemetry();
    expect(t.t95!).toBeGreaterThan(t.meanEvac!);
    expect(sim.series.at(-1)!.evacuated_pct).toBeGreaterThan(98);
  }, 60_000);
  it("is the same for the same seed", () => {
    const [a, b, c] = [run(make(7), 40), run(make(7), 40), run(make(8), 40)];
    expect(a.x).toEqual(b.x);
    expect(a.telemetry()).toEqual(b.telemetry());
    expect(a.x).not.toEqual(c.x);
  }, 60_000);
});
