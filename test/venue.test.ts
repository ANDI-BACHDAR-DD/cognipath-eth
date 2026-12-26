import { describe, expect, it } from "vitest";
import { PLANS } from "@/lib/venue";
import { problemsOf } from "@/lib/venue/check";
import { blocksSight, canSee, clearance, distance, rad, rayHit, visibleCone } from "@/lib/venue/geometry";
import { SLUGS, venueOf } from "@/lib/venue/names";
import { VENUES, type Wall } from "@/lib/venue/types";

const wall = (x1: number, y1: number, x2: number, y2: number, kind: Wall["kind"] = "structure"): Wall => ({ x1, y1, x2, y2, thickness: 0.4, kind });

describe("rays and walls", () => {
  it("meet where they should, and only ahead", () => {
    expect(rayHit({ x: 0, y: 0 }, 1, 0, wall(5, -1, 5, 1))).toBeCloseTo(5);
    expect(rayHit({ x: 0, y: 0 }, -1, 0, wall(5, -1, 5, 1))).toBeNull();
    expect(rayHit({ x: 0, y: 0 }, 1, 0, wall(5, 1, 5, 3))).toBeNull();
    expect(rayHit({ x: 0, y: 0 }, 1, 0, wall(0, 1, 9, 1))).toBeNull();
    expect(rayHit({ x: 0, y: 0 }, Math.SQRT1_2, Math.SQRT1_2, wall(4, 0, 0, 4))).toBeCloseTo(2 * Math.SQRT2);
  });

  it("hide what is behind a wall, but not behind a counter", () => {
    const [a, b] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    expect(canSee(a, b, [wall(5, -1, 5, 1)])).toBe(false);
    expect(canSee(a, b, [wall(5, -1, 5, 1, "counter")])).toBe(true);
    expect(canSee(a, b, [wall(12, -1, 12, 1)])).toBe(true);
  });

  it("clip a view cone at the wall", () => {
    const open = visibleCone({ x: 0, y: 0 }, 0, 120, 10, []);
    const clipped = visibleCone({ x: 0, y: 0 }, 0, 120, 10, [wall(4, -50, 4, 50)]);
    expect(open).toHaveLength(122);
    for (const p of open.slice(1)) expect(distance(p, { x: 0, y: 0 })).toBeCloseTo(10);
    for (const p of clipped) expect(p.x).toBeLessThanOrEqual(4 + 1e-9);
    // Sixty degrees to the side the wall is 8 m away.
    expect(distance(clipped[1]!, { x: 0, y: 0 })).toBeCloseTo(8);
  });

  it("leave room for a body", () => {
    expect(clearance({ x: 0, y: 0 }, { x: 10, y: 0 }, wall(0, 2, 10, 2))).toBeCloseTo(1.8);
    expect(clearance({ x: 0, y: 0 }, { x: 10, y: 0 }, wall(5, -1, 5, 1))).toBeLessThan(0);
  });
});

describe.each(VENUES)("the plan of %s", (code) => {
  const venue = PLANS[code];

  it("is sound: ids, floors, targets, and no path through a wall", () => {
    expect(problemsOf(venue)).toEqual([]);
  });

  it("has everything the brief asks for", () => {
    expect(venue.walls.some((w) => w.kind === "pillar")).toBe(true);
    expect(venue.exits.length).toBeGreaterThanOrEqual(5);
    expect(venue.signage.length).toBeGreaterThanOrEqual(8);
    expect(venue.landmarks.length).toBeGreaterThanOrEqual(3);
    expect(venue.scenarios.map((s) => s.tag)).toEqual(["BASELINE", "INTERVENTION", "EMERGENCY_CLOSURE"]);
    expect(venueOf(SLUGS[code])).toBe(code);
  });

  it("is closed: nobody can look out except through an exit", () => {
    for (const node of venue.graph.nodes.filter((n) => n.kind === "junction")) for (let deg = 0.25; deg < 360; deg += 0.5) {
      const [dx, dy] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
      const hits = venue.walls.filter(blocksSight).flatMap((w) => rayHit(node, dx, dy, w) ?? []);
      if (hits.length) continue;
      const throughExit = venue.exits.some((e) => {
        const half = e.width / 2;
        const across = e.outward_deg % 180 === 0;
        return rayHit(node, dx, dy, across ? { x1: e.x, y1: e.y - half, x2: e.x, y2: e.y + half } : { x1: e.x - half, y1: e.y, x2: e.x + half, y2: e.y }) !== null;
      });
      expect(throughExit, `${node.id} at ${deg}°`).toBe(true);
    }
  });

  it("opens every exit exactly as wide as it says", () => {
    for (const e of venue.exits) {
      const across = e.outward_deg % 180 === 0;
      const ends = venue.walls.flatMap((w) => [[w.x1, w.y1], [w.x2, w.y2]] as const);
      for (const side of [-1, 1]) {
        const [x, y] = across ? [e.x, e.y + (side * e.width) / 2] : [e.x + (side * e.width) / 2, e.y];
        expect(ends.some(([a, b]) => Math.hypot(a - x, b - y) < 1e-6), `${e.id} at ${x}, ${y}`).toBe(true);
      }
    }
  });
});
