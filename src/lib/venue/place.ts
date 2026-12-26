import { NavField } from "../sim/field";
import { distance } from "./geometry";
import type { NavNode, Point, Venue } from "./types";

/** Metres within which something that is dropped jumps to a junction. */
const SNAP = 2.5;
export type Place = Point & { node: NavNode | null; ok: boolean };

/** Where something can be put up: anywhere people can stand, and preferably at a junction, where decisions are made. */
export function createPlacer(venue: Pick<Venue, "graph" | "walls" | "spaces" | "width_meters" | "height_meters">) {
  const junctions = venue.graph.nodes.filter((n) => n.kind === "junction");
  const floor = new NavField(venue.width_meters, venue.height_meters, venue.spaces, venue.walls, junctions[0]!);
  return (p: Point): Place => {
    const node = junctions.reduce((b, n) => (distance(n, p) < distance(b, p) ? n : b));
    if (distance(node, p) <= SNAP) return { x: node.x, y: node.y, node, ok: true };
    const at = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
    return { ...at, node: null, ok: floor.isFree(at.x, at.y) };
  };
}
