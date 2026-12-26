import type { NavEdge, NavNode, Exit, Wall, WallKind } from "./types";

type Gap = readonly [from: number, to: number];
/** false leaves a side out, because the neighbouring space draws it. Gaps are given in plan coordinates. */
type Side = false | readonly Gap[];

function line(at: number, from: number, to: number, gaps: readonly Gap[], horizontal: boolean, thickness: number, kind: WallKind): Wall[] {
  const walls: Wall[] = [];
  let start = from;
  for (const [open, close] of [...[...gaps].sort((a, b) => a[0] - b[0]), [to, to] as const]) {
    if (open > start) walls.push(horizontal ? { x1: start, y1: at, x2: open, y2: at, thickness, kind } : { x1: at, y1: start, x2: at, y2: open, thickness, kind });
    start = close;
  }
  return walls;
}

/** The walls around a rectangle, with openings. */
export function room(x: number, y: number, w: number, h: number, sides: { n?: Side; e?: Side; s?: Side; w?: Side } = {}, thickness = 0.6, kind: WallKind = "structure"): Wall[] {
  const { n = [], e = [], s = [], w: west = [] } = sides;
  return [
    ...(n ? line(y, x, x + w, n, true, thickness, kind) : []),
    ...(e ? line(x + w, y, y + h, e, false, thickness, kind) : []),
    ...(s ? line(y + h, x, x + w, s, true, thickness, kind) : []),
    ...(west ? line(x, y, y + h, west, false, thickness, kind) : []),
  ];
}
/** A closed block in the floor: a kiosk, a counter, a statue's base. */
export const block = (x: number, y: number, w: number, h: number, kind: WallKind = "partition") => room(x, y, w, h, {}, 0.2, kind);
const mm = (metres: number) => Math.round(metres * 1000) / 1000;
export const pillars = (size: number, at: readonly (readonly [x: number, y: number])[]) =>
  at.flatMap(([x, y]) => room(x - size / 2, y - size / 2, size, size, {}, 0.2, "pillar")).map((w) => ({ ...w, x1: mm(w.x1), y1: mm(w.y1), x2: mm(w.x2), y2: mm(w.y2) }));

export const junction = (id: string, x: number, y: number, label: string, occupancy: number): NavNode => ({ id, x, y, kind: "junction", label, occupancy });
export const exitNodes = (exits: readonly Exit[]): NavNode[] => exits.map((e) => ({ id: e.id, x: e.x, y: e.y, kind: "exit", label: e.label, occupancy: 0 }));
export const edges = (list: readonly (readonly [a: string, b: string, width: number])[]): NavEdge[] => list.map(([a, b, width_m]) => ({ id: `${a}~${b}`, a, b, width_m }));
