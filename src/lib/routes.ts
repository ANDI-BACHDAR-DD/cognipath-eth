import { ASSUMPTIONS as MIND } from "./benchmark/model";
import { instructionSlots, STRAIGHT_DEG } from "./benchmark/complexity";
import type { Corridor } from "./closures";
import { SIM } from "./sim/constants";
import { angleBetween, bearing, canSee, distance } from "./venue/geometry";
import type { NavNode, Venue } from "./venue/types";

export type RouteVenue = Pick<Venue, "graph" | "exits" | "landmarks" | "signage" | "walls">;
export type RouteStep = { node: string; action: "start" | "straight" | "left" | "right" | "bend" | "arrive"; at: string; landmark: string | null; slots: number };
export type Route = {
  nodes: NavNode[]; metres: number; turns: number; junctions: number;
  /** Slots of instruction after Duckham and Kulik (2003), eased where a landmark is in view. */
  slots: number;
  /** The same on a scale from 0 to 10. */
  load: number;
  /** For someone who is here for the first time. */
  seconds: number;
  steps: RouteStep[];
};
export type RoutePair = { shortest: Route; simplest: Route; same: boolean };

/** Ours. A conspicuous landmark takes up to half of the effort out of a turn. */
const LANDMARK_RELIEF = 0.5;
/** Ours. A route of this many slots has a load of 5. */
const HALF_LOAD = 20;

/** Everything about the plan that both searches need. What is closed is no way through and no destination, but it still looks like a branch. */
export function createRouter(venue: RouteVenue, blocked: readonly string[] = [], barred: readonly Pick<Corridor, "edges">[] = []) {
  const nodes = new Map(venue.graph.nodes.map((n) => [n.id, n]));
  const shut = new Set([...venue.exits.filter((e) => e.is_blocked).map((e) => e.id), ...blocked]);
  const next = new Map<string, NavNode[]>(venue.graph.nodes.map((n) => [n.id, []]));
  for (const e of venue.graph.edges) { next.get(e.a)!.push(nodes.get(e.b)!); next.get(e.b)!.push(nodes.get(e.a)!); }
  const cut = new Set(barred.flatMap((c) => c.edges));
  const barredWays = new Set(venue.graph.edges.filter((e) => cut.has(e.id)).flatMap((e) => [`${e.a}>${e.b}`, `${e.b}>${e.a}`]));
  const around = (n: NavNode) => next.get(n.id)!;

  /** The most salient landmark that can be seen from a place, and how salient it is. */
  const seen = new Map(venue.graph.nodes.map((n) => {
    const inSight = venue.landmarks.filter((l) => distance(n, l) <= SIM.landmarkNear + SIM.landmarkFar * l.visual_salience && canSee(n, l, venue.walls)).map((l) => ({ name: l.name, salience: (l.visual_salience + l.structural_salience) / 2 }));
    return [n.id, inSight.sort((a, b) => b.salience - a.salience)[0] ?? null];
  }));
  /** Whether a sign that can be read here on the way in points where the route goes. */
  const guided = (from: NavNode, at: NavNode, to: NavNode) => venue.signage.some((s) => {
    const goal = nodes.get(s.target_exit_id);
    if (!goal || shut.has(goal.id) || distance(at, s) > s.range_m || angleBetween(s.angle_deg, bearing(s, at)) > MIND.signReading) return false;
    if (distance(at, s) > 0.5 && angleBetween(bearing(from, at), bearing(at, s)) > MIND.fieldOfView / 2) return false;
    return canSee(at, s, venue.walls) && shortestFrom(at, goal)?.[1]?.id === to.id;
  });

  const slotsOf = (from: NavNode, at: NavNode, to: NavNode) => {
    const slots = instructionSlots(from, at, to, around(at));
    return slots === 1 ? 1 : slots * (1 - LANDMARK_RELIEF * (seen.get(at.id)?.salience ?? 0));
  };

  /** Dijkstra over directed steps, because the effort of a turn depends on where one comes from. Nobody walks through one exit to reach another. */
  function search(start: NavNode, goal: NavNode, cost: (from: NavNode | null, at: NavNode, to: NavNode) => number): NavNode[] | null {
    type State = { path: NavNode[]; cost: number };
    const open: State[] = [{ path: [start], cost: 0 }];
    const settled = new Set<string>();
    while (open.length) {
      const state = open.splice(open.reduce((b, s, i) => (s.cost < open[b]!.cost ? i : b), 0), 1)[0]!;
      const at = state.path.at(-1)!;
      const from = state.path.at(-2) ?? null;
      if (at.id === goal.id) return state.path;
      const key = `${from?.id ?? ""}>${at.id}`;
      if (settled.has(key)) continue;
      settled.add(key);
      for (const to of around(at)) {
        if (to.id === from?.id || barredWays.has(`${at.id}>${to.id}`) || (to.kind === "exit" && (to.id !== goal.id || shut.has(to.id)))) continue;
        open.push({ path: [...state.path, to], cost: state.cost + cost(from, at, to) });
      }
    }
    return null;
  }
  const memo = new Map<string, NavNode[] | null>();
  function shortestFrom(start: NavNode, goal: NavNode) {
    const key = `${start.id}>${goal.id}`;
    if (!memo.has(key)) memo.set(key, search(start, goal, (_, at, to) => distance(at, to)));
    return memo.get(key)!;
  }

  function describe(path: NavNode[]): Route {
    const steps: RouteStep[] = [{ node: path[0]!.id, action: "start", at: path[0]!.label, landmark: seen.get(path[0]!.id)?.name ?? null, slots: 0 }];
    let [metres, slots, turns, junctions, seconds] = [0, 0, 0, 0, 0];
    for (let i = 1; i < path.length; i++) metres += distance(path[i - 1]!, path[i]!);
    for (let i = 1; i < path.length - 1; i++) {
      const [from, at, to] = [path[i - 1]!, path[i]!, path[i + 1]!];
      const effort = slotsOf(from, at, to);
      const branches = around(at).length;
      const change = ((bearing(at, to) - bearing(from, at) + 540) % 360) - 180;
      const straight = Math.abs(change) < STRAIGHT_DEG;
      slots += effort;
      if (!straight) turns++;
      if (branches > 2) {
        junctions++;
        if (!guided(from, at, to)) seconds += MIND.pause + MIND.pausePerWay * (branches - 1);
      }
      steps.push({ node: at.id, action: straight ? "straight" : branches <= 2 ? "bend" : change < 0 ? "left" : "right", at: at.label, landmark: seen.get(at.id)?.name ?? null, slots: effort });
    }
    steps.push({ node: path.at(-1)!.id, action: "arrive", at: path.at(-1)!.label, landmark: null, slots: 0 });
    return { nodes: path, metres, turns, junctions, slots, load: (10 * slots) / (slots + HALF_LOAD), seconds: seconds + metres / MIND.speed.tourist, steps };
  }

  return {
    /** Null when there is no way, or no distance to go. */
    compare(fromId: string, toId: string): RoutePair | null {
      const [from, to] = [nodes.get(fromId), nodes.get(toId)];
      if (!from || !to || from.id === to.id) return null;
      const short = shortestFrom(from, to);
      // Metres only decide between routes that are equally simple.
      const simple = search(from, to, (before, at, next) => (before ? slotsOf(before, at, next) : 0) + distance(at, next) * 1e-4);
      if (!short || !simple) return null;
      return { shortest: describe(short), simplest: describe(simple), same: short.map((n) => n.id).join() === simple.map((n) => n.id).join() };
    },
  };
}
