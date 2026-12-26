import { angleBetween, bearing, canSee, distance } from "../venue/geometry";
import type { Exit, Scenario, Sign, Venue } from "../venue/types";
import { instructionSlots, STRAIGHT_DEG } from "./complexity";
import type { DensityPoint } from "./types";

/**
 * A mesoscopic evacuation model on the navigation graph. People are individuals with their own knowledge and speed, but they
 * move along edges, not freely on the floor: no body forces, no overtaking sideways. It gives the reference numbers until the
 * microscopic Social Force engine exists, and a second opinion on that engine afterwards.
 */
export const ASSUMPTIONS = {
  step: 0.5, limit: 1200, sample: 5,
  /** Free speeds in m/s. */
  speed: { commuter: 1.45, tourist: 1.15, elderly: 0.85 },
  /** Weidmann (1993): v(ρ) = v₀ (1 − exp(−γ (1/ρ − 1/ρ_max))). */
  gamma: 1.913, jam: 5.4, crawl: 0.08,
  /** Nobody enters a cell this full willingly. After ten seconds of pressing they do, up to what crowds have been measured at. */
  full: 5, crush: 8,
  /** Persons per second and metre of door. Published values run from 1.2 to 1.6 (Seyfried et al. 2009). */
  doorFlow: 1.3,
  /** People start within this many seconds of the alarm. */
  reaction: 30,
  fieldOfView: 120, signReading: 70, exitSight: 25,
  /** Seconds of looking around: at least the first, and the second for every way that could be taken. */
  pause: 1.5, pausePerWay: 0.8,
  /** The chance that someone without a cue follows the crowd. */
  herding: 0.4,
  /** One slot of instruction is worth this many metres to someone who knows the building. */
  metresPerSlot: 3,
  cell: 4,
} as const;
const A = ASSUMPTIONS;

type Link = { edge: number; to: number; length: number; width: number };
type Kind = "commuter" | "tourist" | "elderly";
type Person = {
  kind: Kind; pace: number; from: number; to: number; link: Link; at: number; cell: number; wait: number; stuck: number;
  closed: Set<number>; target: number; memory: number; visits: Map<number, number>;
  wrong: boolean; paused: boolean; load: number; decisions: number; out: number;
};
export type Outcome = {
  t95: number | null; meanEvac: number; wrongPct: number; hesitationPct: number; peak: number; load: number; evacuatedPct: number;
  series: DensityPoint[]; edgePeaks: number[]; exits: Record<string, number>;
};

/** mulberry32: small, fast, and the same on every machine. */
export function randomFrom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const walkingSpeed = (free: number, density: number) => (density <= 0 ? free : Math.max(A.crawl, free * (1 - Math.exp(-A.gamma * (1 / density - 1 / A.jam)))));

/** What does not change between replications: lengths, sight lines, and shortest ways. */
export function prepare(venue: Pick<Venue, "graph" | "exits" | "signage" | "walls">, scenario: Pick<Scenario, "added_signs" | "blocked_exits">) {
  const { nodes, edges } = venue.graph;
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const links: Link[][] = nodes.map(() => []);
  edges.forEach((e, edge) => {
    const [a, b] = [index.get(e.a)!, index.get(e.b)!];
    const length = distance(nodes[a]!, nodes[b]!);
    links[a]!.push({ edge, to: b, length, width: e.width_m });
    links[b]!.push({ edge, to: a, length, width: e.width_m });
  });
  const exits = new Map<number, Exit>(venue.exits.map((e) => [index.get(e.id)!, e]));
  const closed = new Set([...venue.exits.filter((e) => e.is_blocked).map((e) => e.id), ...scenario.blocked_exits].map((id) => index.get(id)!));
  const signs = [...venue.signage, ...scenario.added_signs];
  /** A sign can be read from a node when it is near enough, turned towards it, and not hidden. */
  const readable = nodes.map((n) => signs.filter((s) => distance(n, s) <= s.range_m && angleBetween(s.angle_deg, bearing(s, n)) <= A.signReading && canSee(n, s, venue.walls)));
  const exitsInSight = nodes.map((n, i) => [...exits.keys()].filter((e) => e !== i && distance(n, nodes[e]!) <= A.exitSight && canSee(n, nodes[e]!, venue.walls)));
  const slots = (from: number, at: number, to: number) => instructionSlots(nodes[from]!, nodes[at]!, nodes[to]!, links[at]!.map((l) => nodes[l.to]!));

  /** Metres from every node to the nearest of some exits, without the ways that are shut. Nobody walks through one exit to reach another. */
  const distanceTo = (goals: readonly number[], shut: (edge: number) => boolean = () => false) => {
    const metres = nodes.map(() => Infinity);
    for (const g of goals) metres[g] = 0;
    const open = new Set(goals);
    while (open.size) {
      const at = [...open].reduce((best, n) => (metres[n]! < metres[best]! ? n : best));
      open.delete(at);
      for (const l of links[at]!) if (metres[at]! + l.length < metres[l.to]! && !exits.has(l.to) && !shut(l.edge)) { metres[l.to] = metres[at]! + l.length; open.add(l.to); }
    }
    return metres;
  };
  const openExits = [...exits.keys()].filter((e) => !closed.has(e));
  return { nodes, edges, links, exits, closed, signs, readable, exitsInSight, slots, distanceTo, openExits, toOpen: distanceTo(openExits), toExit: new Map([...exits.keys()].map((e) => [e, distanceTo([e])])) };
}
export type Prepared = ReturnType<typeof prepare>;

/** The next node for someone who knows the building: metres plus the effort of the instructions, to the best exit they believe is open. shut has a bit for every edge they know to be barred. */
export function knownWay(p: Prepared, cache: Map<string, number>, from: number, at: number, closed: ReadonlySet<number>, avoidEscalators: boolean, shut = 0n): number {
  const key = `${from},${at},${[...closed].sort((a, b) => a - b).join(".")},${avoidEscalators},${shut}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const goals = (strict: boolean) => new Set([...p.exits].filter(([n, e]) => !closed.has(n) && !(strict && e.kind === "escalator")).map(([n]) => n));
  const goal = goals(avoidEscalators);
  // Dijkstra over directed edges, because what a turn costs depends on where one comes from.
  type State = { from: number; at: number; cost: number; first: number };
  const best = new Map<string, number>();
  const open: State[] = [{ from, at, cost: 0, first: -1 }];
  let answer = -1;
  while (open.length) {
    const i = open.reduce((b, s, j) => (s.cost < open[b]!.cost ? j : b), 0);
    const state = open.splice(i, 1)[0]!;
    if (goal.has(state.at) && state.first >= 0) { answer = state.first; break; }
    const id = `${state.from},${state.at}`;
    if ((best.get(id) ?? Infinity) <= state.cost) continue;
    best.set(id, state.cost);
    for (const l of p.links[state.at]!) {
      if ((p.exits.has(l.to) && !goal.has(l.to)) || (shut && (shut >> BigInt(l.edge)) & 1n)) continue;
      const effort = state.from < 0 ? 0 : A.metresPerSlot * p.slots(state.from, state.at, l.to);
      open.push({ from: state.at, at: l.to, cost: state.cost + l.length + effort, first: state.first < 0 ? l.to : state.first });
    }
  }
  cache.set(key, answer);
  return answer;
}

export function simulate(venue: Venue, p: Prepared, seed: number): Outcome {
  const random = randomFrom(seed);
  const routes = new Map<string, number>();
  // Every edge is cut into cells of about four metres. Density, and with it speed, is counted per cell.
  const cells = p.edges.map((e) => {
    const length = p.links.flat().find((l) => p.edges[l.edge] === e)!.length;
    const n = Math.max(1, Math.round(length / A.cell));
    return { n, size: length / n, area: (length / n) * e.width_m, count: new Int32Array(n), peak: 0, length };
  });
  /** Cells are numbered from the edge's a end. People are measured from the node they left. */
  const cellAt = (edge: number, from: number, at: number) => {
    const c = cells[edge]!;
    const forward = p.nodes[from]!.id === p.edges[edge]!.a;
    return Math.min(c.n - 1, Math.max(0, Math.floor((forward ? at : c.length - at) / c.size)));
  };
  const isFull = (c: (typeof cells)[number], cell: number, who: Person) => c.count[cell]! / c.area >= (who.stuck < 10 ? A.full : A.crush);
  const flow = p.nodes.map(() => new Map<number, number>());

  const linkWeights: { from: number; link: Link; weight: number }[] = p.nodes.flatMap((n, from) => {
    const usable = p.links[from]!.filter((l) => !p.exits.has(l.to));
    return usable.map((link) => ({ from, link, weight: n.occupancy / usable.length }));
  });
  const totalWeight = linkWeights.reduce((s, l) => s + l.weight, 0);
  const people: Person[] = Array.from({ length: venue.agents }, (_, i) => {
    let pick = random() * totalWeight;
    const start = linkWeights.find((l) => (pick -= l.weight) < 0) ?? linkWeights.at(-1)!;
    const share = ((i + 0.5) / venue.agents) * 100;
    const kind: Kind = share < venue.mix.commuter ? "commuter" : share < venue.mix.commuter + venue.mix.tourist ? "tourist" : "elderly";
    // They stand somewhere on the half of the edge nearest to the node they belong to, and walk to that node first.
    const away = random() * start.link.length * 0.5;
    const back: Link = { ...start.link, to: start.from };
    const at = start.link.length - away;
    const cell = cellAt(back.edge, start.link.to, at);
    cells[back.edge]!.count[cell]!++;
    return { kind, pace: A.speed[kind] * (0.85 + 0.3 * random()), from: start.link.to, to: start.from, link: back, at, cell, wait: random() * A.reaction, stuck: 0,
      closed: new Set(), target: -1, memory: 0, visits: new Map(), wrong: false, paused: false, load: 0, decisions: 0, out: -1 };
  });

  /** Follows signs, exits in sight and, for one more junction, what was just read. Returns -1 when there is nothing to go by. */
  const cue = (who: Person, fov: number): number => {
    const heading = bearing(p.nodes[who.from]!, p.nodes[who.to]!);
    const here = p.nodes[who.to]!;
    const inView = (o: { x: number; y: number }) => distance(here, o) < 0.5 || angleBetween(heading, bearing(here, o)) <= fov / 2;
    const near = (list: readonly number[]) => list.filter((e) => !who.closed.has(e) && inView(p.nodes[e]!)).sort((a, b) => distance(here, p.nodes[a]!) - distance(here, p.nodes[b]!))[0];
    const exit = near(p.exitsInSight[who.to]!);
    if (exit !== undefined) return exit;
    let best: Sign | undefined;
    for (const s of p.readable[who.to]!) if (!who.closed.has(nodeOf(s)) && inView(s) && (!best || distance(here, s) < distance(here, best))) best = s;
    return best ? nodeOf(best) : -1;
  };
  const sought = (who: Person) => p.exitsInSight[who.to]!.includes(who.target) || p.readable[who.to]!.some((s) => nodeOf(s) === who.target);
  const nodeIndex = new Map(p.nodes.map((n, i) => [n.id, i]));
  const nodeOf = (s: Sign) => nodeIndex.get(s.target_exit_id)!;
  const towards = (goal: number, at: number) => {
    const metres = p.toExit.get(goal)!;
    return p.links[at]!.reduce((best, l) => (l.length + metres[l.to]! < best.length + metres[best.to]! ? l : best)).to;
  };

  /** Chooses the next node at a junction, and books what the choice cost. */
  const decide = (who: Person) => {
    const at = who.to;
    const ways = p.links[at]!;
    for (const e of p.exitsInSight[at]!) if (p.closed.has(e)) who.closed.add(e);
    who.visits.set(at, (who.visits.get(at) ?? 0) + 1);
    let guided = true;
    let next = -1;
    if (who.kind !== "tourist") next = knownWay(p, routes, who.from, at, who.closed, who.kind === "elderly");
    else {
      if (who.closed.has(who.target)) who.target = -1;
      // Someone who has read a sign looks all around for that one destination, and ahead for any other.
      let goal = who.target >= 0 && sought(who) ? who.target : cue(who, A.fieldOfView);
      if (goal < 0 && who.target >= 0 && who.memory > 0) {
        // Nothing new to read. Someone who read a sign at the last junction keeps going straight on.
        const heading = bearing(p.nodes[who.from]!, p.nodes[at]!);
        const straight = ways.find((l) => l.to !== who.from && !(p.exits.has(l.to) && who.closed.has(l.to)) && angleBetween(heading, bearing(p.nodes[at]!, p.nodes[l.to]!)) < STRAIGHT_DEG);
        who.memory--;
        if (straight) next = straight.to;
      }
      if (next < 0 && goal < 0) {
        who.wait = (A.pause + A.pausePerWay * (ways.length - 1)) * (0.7 + 0.6 * random());
        if (ways.length > 2) who.paused = true;
        goal = cue(who, 360);
      }
      if (goal >= 0) { who.target = goal; who.memory = 1; next = towards(goal, at); }
      if (next < 0) {
        guided = false;
        who.target = -1;
        const options = ways.filter((l) => !(p.exits.has(l.to) && who.closed.has(l.to)));
        const onward = options.filter((l) => l.to !== who.from);
        const pool = onward.length ? onward : options;
        const crowd = pool.reduce((best, l) => ((flow[at]!.get(l.to) ?? 0) > (flow[at]!.get(best.to) ?? 0) ? l : best), pool[0]!);
        if (random() < A.herding && (flow[at]!.get(crowd.to) ?? 0) > 0) next = crowd.to;
        else {
          const weight = (l: Link) => 1 / (1 + (who.visits.get(l.to) ?? 0));
          let pick = random() * pool.reduce((s, l) => s + weight(l), 0);
          next = (pool.find((l) => (pick -= weight(l)) < 0) ?? pool.at(-1)!).to;
        }
      }
    }
    if (next < 0) next = who.from;
    // A wrong turn leads to a closed exit, or away from the exit one is looking for, or, without one in mind, away from the
    // nearest open one. People who know the building may prefer another exit, so for them only turning back counts.
    if (p.closed.has(next)) who.wrong = true;
    else if (who.kind !== "tourist") who.wrong ||= who.decisions > 0 && next === who.from;
    else {
      const metres = who.target >= 0 && !p.closed.has(who.target) ? p.toExit.get(who.target)! : p.toOpen;
      if (metres[next]! > metres[at]! + 1) who.wrong = true;
    }
    // Being guided halves the effort. The index is capped at 10.
    who.load += Math.min(10, p.slots(who.from, at, next) * (guided ? 0.5 : 1));
    who.decisions++;
    flow[at]!.set(next, (flow[at]!.get(next) ?? 0) + 1);
    return next;
  };

  const budget = new Map(p.openExits.map((e) => [e, 0]));
  const leftBy = new Map<number, number>();
  const pending = new Map<Person, Link>();
  const series: DensityPoint[] = [];
  const gone: number[] = [];
  let peak = 0;
  for (let step = 0; step * A.step <= A.limit && gone.length < people.length; step++) {
    const t = step * A.step;
    for (const [e, b] of budget) {
      const rate = A.doorFlow * p.exits.get(e)!.width * A.step;
      budget.set(e, Math.min(b + rate, 1 + rate));
    }
    for (let k = 0; k < people.length; k++) {
      // Another person goes first in every step, so nobody is favoured at a door.
      const who = people[(k + step * 7) % people.length]!;
      if (who.out >= 0) continue;
      if (who.wait > 0) { who.wait -= A.step; continue; }
      const c = cells[who.link.edge]!;
      let at = who.at;
      if (at < who.link.length) {
        at = Math.min(who.link.length, at + walkingSpeed(who.pace, c.count[who.cell]! / c.area) * A.step);
        const cell = cellAt(who.link.edge, who.from, at);
        if (cell !== who.cell && isFull(c, cell, who)) { who.stuck += A.step; continue; }
        if (cell !== who.cell) { c.count[who.cell]!--; c.count[cell]!++; who.cell = cell; who.stuck = 0; }
        who.at = at;
        if (at < who.link.length) continue;
      }
      if (p.exits.has(who.to)) {
        if (p.closed.has(who.to)) {
          who.closed.add(who.to);
          who.wrong = true;
          who.target = -1;
          who.wait = A.pause;
          const back = p.links[who.to]![0]!;
          [who.from, who.to, who.link, who.at] = [who.to, back.to, back, 0];
          continue;
        }
        if (budget.get(who.to)! < 1) continue;
        budget.set(who.to, budget.get(who.to)! - 1);
        c.count[who.cell]!--;
        who.out = t;
        gone.push(t);
        leftBy.set(who.to, (leftBy.get(who.to) ?? 0) + 1);
        continue;
      }
      let link = pending.get(who);
      if (!link) {
        const next = decide(who);
        link = p.links[who.to]!.find((l) => l.to === next)!;
        pending.set(who, link);
        if (who.wait > 0) continue;
      }
      const cell = cellAt(link.edge, who.to, 0);
      const target = cells[link.edge]!;
      if (isFull(target, cell, who)) { who.stuck += A.step; continue; }
      c.count[who.cell]!--;
      target.count[cell]!++;
      pending.delete(who);
      [who.from, who.to, who.link, who.at, who.cell, who.stuck] = [who.to, link.to, link, 0, cell, 0];
    }
    let now = 0;
    for (const c of cells) {
      let most = 0;
      for (const n of c.count) if (n > most) most = n;
      const density = most / c.area;
      if (density > c.peak) c.peak = density;
      if (density > now) now = density;
    }
    if (now > peak) peak = now;
    if (t % A.sample === 0) series.push({ t, peak: now, evacuated_pct: (100 * gone.length) / people.length });
  }
  const need = Math.ceil(people.length * 0.95);
  const share = (n: number) => (100 * n) / people.length;
  return {
    t95: gone.length >= need ? gone[need - 1]! : null, meanEvac: gone.reduce((s, t) => s + t, 0) / Math.max(1, gone.length),
    wrongPct: share(people.filter((w) => w.wrong).length), hesitationPct: share(people.filter((w) => w.paused).length), peak,
    load: people.reduce((s, w) => s + (w.decisions ? w.load / w.decisions : 0), 0) / people.length, evacuatedPct: share(gone.length),
    series, edgePeaks: cells.map((c) => c.peak), exits: Object.fromEntries([...leftBy].map(([n, count]) => [p.nodes[n]!.id, share(count)])),
  };
}
