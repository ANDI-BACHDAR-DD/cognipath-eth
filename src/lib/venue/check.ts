import { clearance, distance } from "./geometry";
import type { Point, Space, Venue } from "./types";

const inside = (p: Point, s: Space) => p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h;
/** Shoulder width of one person, with a little room. */
const BODY = 0.6;

/** Everything that would make a plan unusable for a simulation, in words. An empty list means it is sound. */
export function problemsOf(venue: Venue): string[] {
  const problems: string[] = [];
  const nodes = new Map(venue.graph.nodes.map((n) => [n.id, n]));
  const exitIds = new Set(venue.exits.map((e) => e.id));
  const signs = [...venue.signage, ...venue.scenarios.flatMap((s) => s.added_signs)];
  const onFloor = (p: Point) => venue.spaces.some((s) => inside(p, s));

  const ids = [venue.exits, venue.landmarks, signs, venue.graph.nodes, venue.graph.edges, venue.spaces];
  for (const list of ids) if (new Set(list.map((i) => i.id)).size !== list.length) problems.push("An id is used twice");
  for (const w of venue.walls) if (Math.min(w.x1, w.x2, w.y1, w.y2) < 0 || Math.max(w.x1, w.x2) > venue.width_meters || Math.max(w.y1, w.y2) > venue.height_meters || !(w.thickness > 0)) problems.push("A wall lies outside the plan");
  for (const item of [...venue.exits, ...venue.landmarks, ...signs, ...venue.graph.nodes]) if (!onFloor(item)) problems.push(`${item.id} is not on any floor`);
  for (const sign of signs) if (!exitIds.has(sign.target_exit_id)) problems.push(`${sign.id} points to an exit that does not exist`);
  for (const s of venue.scenarios) for (const id of s.blocked_exits) if (!exitIds.has(id)) problems.push(`${s.tag} blocks an exit that does not exist`);

  const next = new Map<string, string[]>();
  for (const edge of venue.graph.edges) {
    const [a, b] = [nodes.get(edge.a), nodes.get(edge.b)];
    if (!a || !b) { problems.push(`${edge.id} ends nowhere`); continue; }
    if (distance(a, b) < 1) problems.push(`${edge.id} is too short`);
    for (const w of venue.walls) if (clearance(a, b, w) < BODY / 2) { problems.push(`${edge.id} runs into a ${w.kind} at ${w.x1}, ${w.y1}`); break; }
    next.set(edge.a, [...(next.get(edge.a) ?? []), edge.b]);
    next.set(edge.b, [...(next.get(edge.b) ?? []), edge.a]);
  }
  for (const exit of venue.exits) if (exit.width < 2) problems.push(`${exit.id} is narrower than two people`);
  for (const exit of venue.exits) if (next.get(exit.id)?.length !== 1) problems.push(`${exit.id} needs exactly one way in`);
  const reached = new Set([venue.graph.nodes[0]!.id]);
  for (const id of reached) for (const other of next.get(id) ?? []) reached.add(other);
  if (reached.size !== nodes.size) problems.push("Part of the building cannot be reached");
  return problems;
}
