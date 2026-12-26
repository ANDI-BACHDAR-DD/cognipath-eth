import { rayHit } from "./venue/geometry";
import type { NavEdge, NavNode, Point, Venue, Wall } from "./venue/types";

type Plan = Pick<Venue, "graph" | "exits" | "walls" | "spaces">;
type Line = { x1: number; y1: number; x2: number; y2: number };
/** A passage or gate that can be shut, with the line where the barrier stands. edges are the ways of the graph that it cuts. */
export type Corridor = Line & { id: string; label: string; x: number; y: number; edges: string[] };

/** Passages that carry no name on the plan. */
const NAMES: Readonly<Record<string, string>> = {
  "passage-loewenstrasse-south": "Passage Löwenstrasse, south", "link-west": "Link to Löwenstrasse", "link-centre": "Link to Bahnhofstrasse", "link-east": "Link to Bahnhofplatz", "link-north": "Link concourse–Bahnhofplatz",
};
/** An opening between two halls wider than this is no gate any more. */
const WIDEST_GATE = 40;

const mm = (metres: number) => Math.round(metres * 1000) / 1000;
const crosses = (a: Point, b: Point, c: Line) => {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const hit = rayHit(a, (b.x - a.x) / length, (b.y - a.y) / length, c);
  return hit !== null && hit <= length;
};

/** Everything that a barrier from wall to wall would really shut. In an open hall people would walk around it. */
export function corridorsOf(plan: Plan): Corridor[] {
  const { graph, walls, spaces } = plan;
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const shell = walls.filter((w) => w.kind === "structure");
  const ends = (e: NavEdge) => [nodes.get(e.a)!, nodes.get(e.b)!] as [NavNode, NavNode];
  const lines: { id: string; label: string; line: Line }[] = [];
  // An exit at the end of a way is shut by closing the exit itself.
  const ways = graph.edges.filter((e) => ends(e).every((n) => n.kind !== "exit"));

  for (const s of spaces.filter((o) => o.kind === "passage")) {
    const middle = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
    const options = ways.flatMap((edge) => {
      const [a, b] = ends(edge);
      const upright = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      return Array.from({ length: 15 }, (_, k) => 0.15 + k * 0.05).flatMap((t) => {
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        if (p.x < s.x + 0.5 || p.x > s.x + s.w - 0.5 || p.y < s.y + 0.5 || p.y > s.y + s.h - 0.5) return [];
        const [dx, dy] = upright ? [0, 1] : [1, 0];
        const reach = (sign: 1 | -1) => shell.reduce((m, w) => Math.min(m, rayHit(p, dx * sign, dy * sign, w) ?? Infinity), Infinity);
        const [before, after] = [reach(-1), reach(1)];
        // Where the walls are further apart than the passage is wide, another one joins it.
        if (before + after > (upright ? s.h : s.w) + 0.1) return [];
        return [{ off: Math.hypot(p.x - middle.x, p.y - middle.y), line: { x1: mm(p.x - dx * before), y1: mm(p.y - dy * before), x2: mm(p.x + dx * after), y2: mm(p.y + dy * after) } }];
      });
    });
    const best = options.sort((a, b) => a.off - b.off)[0];
    if (best) lines.push({ id: `c-${s.id}`, label: NAMES[s.id] ?? s.label, line: best.line });
  }

  // Gates: gaps in a wall between two halls.
  for (const edge of ways) {
    const [a, b] = ends(edge);
    if (lines.some(({ line }) => crosses(a, b, line))) continue;
    for (const horizontal of [true, false]) {
      const along = (w: Wall) => (horizontal ? w.y1 === w.y2 : w.x1 === w.x2);
      for (const at of new Set(shell.filter(along).map((w) => (horizontal ? w.y1 : w.x1)))) {
        const [from, to] = horizontal ? [a.y, b.y] : [a.x, b.x];
        if ((from - at) * (to - at) >= 0) continue;
        const t = (at - from) / (to - from);
        const p = horizontal ? a.x + (b.x - a.x) * t : a.y + (b.y - a.y) * t;
        // The mouth of a passage is no gate of its own.
        const [px, py] = horizontal ? [p, at] : [at, p];
        if (spaces.some((o) => o.kind === "passage" && px >= o.x && px <= o.x + o.w && py >= o.y && py <= o.y + o.h)) continue;
        const faces = shell.filter((w) => along(w) && (horizontal ? w.y1 : w.x1) === at).flatMap((w) => (horizontal ? [w.x1, w.x2] : [w.y1, w.y2]));
        const [low, high] = [Math.max(...faces.filter((v) => v <= p)), Math.min(...faces.filter((v) => v >= p))];
        if (!(high - low <= WIDEST_GATE)) continue;
        lines.push({ id: `c-${edge.id}`, label: a.label, line: horizontal ? { x1: low, y1: at, x2: high, y2: at } : { x1: at, y1: low, x2: at, y2: high } });
      }
    }
  }
  return lines
    .map(({ id, label, line }) => ({ id, label, ...line, x: (line.x1 + line.x2) / 2, y: (line.y1 + line.y2) / 2, edges: ways.filter((e) => crosses(...ends(e), line)).map((e) => e.id) }))
    // What is the only way out of a room can never be shut.
    .filter((c) => c.edges.length > 0 && cutOff(plan, [], [c]).length === 0);
}

/** The names of the places from which nobody could leave. Escalators do not count, because not everyone can use them. Empty means it is safe. */
export function cutOff({ graph, exits }: Pick<Venue, "graph" | "exits">, blocked: readonly string[], barred: readonly Pick<Corridor, "edges">[]): string[] {
  const cut = new Set(barred.flatMap((c) => c.edges));
  const next = new Map<string, string[]>(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) if (!cut.has(e.id)) { next.get(e.a)!.push(e.b); next.get(e.b)!.push(e.a); }
  const isExit = new Set(exits.map((e) => e.id));
  const reached = new Set(exits.filter((e) => !e.is_blocked && !blocked.includes(e.id) && e.kind !== "escalator").map((e) => e.id));
  for (const id of reached) for (const other of next.get(id)!) if (!isExit.has(other)) reached.add(other);
  return graph.nodes.filter((n) => n.kind === "junction" && !reached.has(n.id)).map((n) => n.label);
}
