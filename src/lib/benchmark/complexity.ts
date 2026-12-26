import { angleBetween, bearing } from "../venue/geometry";
import type { NavNode } from "../venue/types";

/** Below this change of direction people say "straight on". The paper names no angle, so this one is ours. */
export const STRAIGHT_DEG = 30;

/**
 * Slots needed to instruct one movement through a node, after Mark (1986) as used by Duckham and Kulik (2003):
 * 1 straight on, 4 a bend without a junction, 6 a turn at a T-junction, 5 + degree a turn at any other junction.
 */
export function instructionSlots(from: NavNode, at: NavNode, to: NavNode, neighbours: readonly NavNode[]): number {
  const heading = bearing(from, at);
  const isStraight = (n: NavNode) => angleBetween(heading, bearing(at, n)) < STRAIGHT_DEG;
  if (isStraight(to)) return 1;
  if (neighbours.length <= 2) return 4;
  if (neighbours.length === 3 && !neighbours.some((n) => n.id !== from.id && isStraight(n))) return 6;
  return 5 + neighbours.length;
}
