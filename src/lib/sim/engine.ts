import { ASSUMPTIONS as MIND, knownWay, prepare, randomFrom, type Prepared } from "../benchmark/model";
import { STRAIGHT_DEG } from "../benchmark/complexity";
import { corridorsOf, type Corridor } from "../closures";
import { angleBetween, bearing, blocksSight, rad } from "../venue/geometry";
import type { Mix, Sign, Venue, Wall } from "../venue/types";
import { FORCE, KINDS, SIM, STATES, type AgentState, type Kind } from "./constants";
import { DensityMap } from "./density";
import { NavField, openingOf, pointToWall } from "./field";
import { attention, contactForce } from "./forces";
import { SpatialHash } from "./hash";

export type SimVenue = Pick<Venue, "walls" | "spaces" | "exits" | "landmarks" | "signage" | "graph" | "width_meters" | "height_meters">;
/** blocked are ids of exits, barred are ids of corridors. */
export type SimSetup = { agents: number; mix: Mix; signs: Sign[]; blocked: readonly string[]; barred?: readonly string[]; seed: number };

const [WAITING, NAVIGATING, , HESITATING, HERDING, OUT] = STATES.map((_, i) => i) as [number, number, number, number, number, number];
const [COMMUTER, TOURIST, ELDERLY] = [0, 1, 2];
const SLOTS = 4;
const LANDMARK = 100;

export type Remembered = { kind: "sign" | "landmark"; id: string; name: string };
export type Portrait = {
  index: number; kind: Kind; state: AgentState; x: number; y: number; gaze: number; speed: number; density: number;
  memory: Remembered[]; target: string | null; load: number; decisions: number; wrong: boolean; knowsClosed: string[];
};
export type Telemetry = {
  time: number; people: number; out: number; outPct: number; t95: number | null; projected: number | null; meanEvac: number | null;
  density: number; peak: number; wrongPct: number; pausedPct: number; hesitating: number; herding: number; load: number; done: boolean;
};

/**
 * Everyone as a body among bodies. Forces come from Helbing, Farkas and Vicsek (2000), decisions from the same rules as the
 * reference model, but what people see depends on where they really stand and look. All state lives in typed arrays, outside React.
 */
export class Simulation {
  readonly count: number;
  readonly x: Float64Array; readonly y: Float64Array; readonly vx: Float64Array; readonly vy: Float64Array;
  /** Degrees, clockwise from east. */
  readonly gaze: Float64Array;
  readonly radius: Float64Array;
  readonly kind: Uint8Array;
  readonly state: Uint8Array;
  readonly present: Uint8Array;
  readonly signs: Sign[];
  /** How many first-time visitors have read each sign. */
  readonly readers: Int32Array;
  /** How many people left by each exit, by exit id. */
  readonly leftBy: Record<string, number> = {};
  readonly density: DensityMap;
  readonly series: { t: number; peak: number; evacuated_pct: number }[] = [];
  time = 0;
  out = 0;
  peak = 0;

  private readonly plan: Prepared;
  private readonly random: () => number;
  private readonly routes = new Map<string, number>();
  private readonly nav: NavField;
  private readonly hash: SpatialHash;
  private readonly fields = new Map<number, Float32Array>();
  private solid: Wall[] = [];
  private wallsNear: Int32Array[] = [];
  private readonly wallCols: number;
  private readonly opaque: Float64Array;
  private readonly arrive: Float64Array;
  private readonly openings: { node: number; open: boolean; readonly x: number; readonly y: number; nx: number; ny: number; half: number }[];
  private readonly nodeOfExit = new Map<string, number>();
  private readonly corridors: Corridor[];
  /** Bit k: barrier k stands. */
  private standing = 0;
  /** For every edge, the barriers that can cut it. */
  private readonly cuts: Uint32Array;
  /** Metres to an exit, by exit and by the barriers someone knows of. */
  private readonly metres = new Map<string, number[]>();

  private readonly pace: Float64Array; private readonly dx: Float64Array; private readonly dy: Float64Array;
  private readonly from: Int16Array; private readonly to: Int16Array; private readonly target: Int16Array;
  private readonly recall: Uint8Array; private readonly wait: Float64Array; private readonly sweepFrom: Float64Array; private readonly sweepLong: Float64Array; private readonly readUntil: Float64Array;
  private readonly closed: Uint32Array; private readonly barred: Uint32Array; private readonly read: Uint32Array;
  private readonly visits: Uint8Array;
  private readonly memory: Int16Array;
  private readonly wrong: Uint8Array; private readonly paused: Uint8Array; private readonly load: Float64Array; private readonly decisions: Uint16Array;
  private readonly best: Float64Array; private readonly bestAt: Float64Array;
  private readonly flow: Float64Array[];
  private readonly leaving: number[] = [];
  private t95: number | null = null;
  private steps = 0;
  private readonly force = { x: 0, y: 0 };
  private readonly near = { x: 0, y: 0 };

  constructor(private readonly venue: SimVenue, setup: SimSetup) {
    const n = (this.count = setup.agents);
    const floats = () => new Float64Array(n);
    [this.x, this.y, this.vx, this.vy, this.gaze, this.radius, this.pace, this.dx, this.dy] = [floats(), floats(), floats(), floats(), floats(), floats(), floats(), floats(), floats()];
    [this.wait, this.sweepFrom, this.sweepLong, this.readUntil, this.load, this.best, this.bestAt] = [floats(), floats(), floats(), floats(), floats(), floats(), floats()];
    [this.kind, this.state, this.present, this.recall, this.wrong, this.paused] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n).fill(1), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    [this.from, this.to, this.target] = [new Int16Array(n), new Int16Array(n), new Int16Array(n).fill(-1)];
    [this.closed, this.barred, this.read, this.decisions] = [new Uint32Array(n), new Uint32Array(n), new Uint32Array(n), new Uint16Array(n)];
    this.memory = new Int16Array(n * SLOTS).fill(-1);
    this.best.fill(Infinity);
    this.random = randomFrom(setup.seed);
    this.signs = [...venue.signage, ...setup.signs];
    if (this.signs.length > 32) throw new Error("A plan can hold up to 32 signs");
    this.readers = new Int32Array(this.signs.length);
    this.plan = prepare(venue, { added_signs: setup.signs, blocked_exits: [...setup.blocked] });
    const { nodes, links, exits } = this.plan;
    this.corridors = corridorsOf(venue);
    if (this.corridors.length > 32) throw new Error("A plan can hold up to 32 corridors that can be shut");
    this.cuts = Uint32Array.from(venue.graph.edges, (e) => this.corridors.reduce((bits, c, k) => (c.edges.includes(e.id) ? bits | (1 << k) : bits), 0));
    this.visits = new Uint8Array(n * nodes.length);
    this.flow = links.map((l) => new Float64Array(l.length));
    this.openings = [...exits].map(([node, e]) => {
      this.nodeOfExit.set(e.id, node);
      this.leftBy[e.id] = 0;
      return { node, open: true, x: e.x, y: e.y, nx: Math.cos(rad(e.outward_deg)), ny: Math.sin(rad(e.outward_deg)), half: e.width / 2 };
    });
    // People turn off a junction before they reach its exact middle, the wider the ways the earlier.
    this.arrive = Float64Array.from(links, (l) => Math.max(1.6, Math.min(4, Math.min(...l.map((k) => k.width)) / 2)));

    this.nav = new NavField(venue.width_meters, venue.height_meters, venue.spaces, venue.walls, nodes[0]!);
    this.hash = new SpatialHash(venue.width_meters, venue.height_meters, SIM.hashCell, n);
    this.density = new DensityMap(venue.width_meters, venue.height_meters);
    this.opaque = Float64Array.from(venue.walls.filter(blocksSight).flatMap((w) => [w.x1, w.y1, w.x2, w.y2]));

    this.wallCols = Math.ceil(venue.width_meters / SIM.hashCell);
    this.close(setup.blocked, setup.barred ?? []);
    this.populate(setup);
    this.density.update(this.x, this.y, this.present);
    this.peak = this.density.peak;
    this.sample();
  }

  // ---------------------------------------------------------------------------------------------------------------- setting up

  /** Shuts these exits and corridors, and opens all others. Works at any moment: people find out when they see it. */
  close(blocked: readonly string[], barred: readonly string[]) {
    const { venue, plan } = this;
    const shut = venue.exits.filter((e) => e.is_blocked || blocked.includes(e.id));
    plan.closed = new Set(shut.map((e) => this.nodeOfExit.get(e.id)!));
    plan.openExits = [...plan.exits.keys()].filter((e) => !plan.closed.has(e));
    this.standing = this.corridors.reduce((bits, c, k) => (barred.includes(c.id) ? bits | (1 << k) : bits), 0) >>> 0;
    plan.toOpen = plan.distanceTo(plan.openExits, (edge) => (this.cuts[edge]! & this.standing) !== 0);
    for (const o of this.openings) o.open = !plan.closed.has(o.node);
    // What is closed is a wall for the body, not for the eyes.
    const barriers = [...shut.map((e) => { const { a, b } = openingOf(e); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }; }), ...this.corridors.filter((_, k) => (this.standing >>> k) & 1)];
    this.solid = [...venue.walls, ...barriers.map(({ x1, y1, x2, y2 }): Wall => ({ x1, y1, x2, y2, thickness: 0.3, kind: "partition" }))];
    this.wallsNear = Array.from({ length: this.wallCols * Math.ceil(venue.height_meters / SIM.hashCell) }, (_, c) => {
      const [cx, cy] = [((c % this.wallCols) + 0.5) * SIM.hashCell, (Math.floor(c / this.wallCols) + 0.5) * SIM.hashCell];
      const list: number[] = [];
      this.solid.forEach((w, k) => { if (pointToWall(cx, cy, w, this.near) < SIM.hashCell * Math.SQRT1_2 + SIM.reach + FORCE.radius.high + w.thickness / 2) list.push(k); });
      return Int32Array.from(list);
    });
  }
  private populate({ agents, mix }: SimSetup) {
    const { nodes, links, exits } = this.plan;
    const starts = nodes.flatMap((node, at) => { const usable = links[at]!.filter((l) => !exits.has(l.to)); return usable.map((link) => ({ at, link, weight: node.occupancy / usable.length })); });
    const total = starts.reduce((s, l) => s + l.weight, 0);
    for (let i = 0; i < agents; i++) {
      const share = ((i + 0.5) / agents) * 100;
      this.kind[i] = share < mix.commuter ? COMMUTER : share < mix.commuter + mix.tourist ? TOURIST : ELDERLY;
      const kind = KINDS[this.kind[i]!]!;
      this.radius[i] = FORCE.radius.low + (FORCE.radius.high - FORCE.radius.low) * this.random();
      this.pace[i] = MIND.speed[kind] * (0.85 + 0.3 * this.random());
      this.wait[i] = this.random() * MIND.reaction;
      let pick = this.random() * total;
      const start = starts.find((l) => (pick -= l.weight) < 0) ?? starts.at(-1)!;
      const [a, b] = [nodes[start.at]!, nodes[start.link.to]!];
      const [ux, uy] = [(b.x - a.x) / start.link.length, (b.y - a.y) / start.link.length];
      // Somewhere on the half of the way that belongs to this node, anywhere across its width, and not on top of someone.
      for (let attempt = 0; attempt < 24; attempt++) {
        const along = this.random() * start.link.length * 0.5;
        const across = (this.random() - 0.5) * start.link.width * 1.1;
        const [px, py] = [a.x + ux * along - uy * across, a.y + uy * along + ux * across];
        if (!this.nav.isFree(px, py) && attempt < 23) continue;
        let clear = true;
        for (let j = 0; j < i && clear; j++) clear = Math.hypot(this.x[j]! - px, this.y[j]! - py) > 0.62;
        if (clear || attempt === 23) { [this.x[i], this.y[i]] = this.nav.isFree(px, py) ? [px, py] : [a.x, a.y]; break; }
      }
      this.from[i] = start.link.to;
      this.to[i] = start.at;
      this.gaze[i] = bearing({ x: this.x[i]!, y: this.y[i]! }, a);
    }
  }
  private fieldTo(node: number): Float32Array {
    let field = this.fields.get(node);
    if (!field) {
      const exit = this.plan.exits.get(node);
      field = exit ? this.nav.toExit(exit) : this.nav.toPoint(this.plan.nodes[node]!);
      this.fields.set(node, field);
    }
    return field;
  }

  // -------------------------------------------------------------------------------------------------------------------- seeing

  /** Nothing opaque between two points. */
  private sees(ax: number, ay: number, bx: number, by: number): boolean {
    const w = this.opaque;
    const [dx, dy] = [bx - ax, by - ay];
    for (let k = 0; k < w.length; k += 4) {
      const [ex, ey] = [w[k + 2]! - w[k]!, w[k + 3]! - w[k + 1]!];
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const [ox, oy] = [w[k]! - ax, w[k + 1]! - ay];
      const along = (ox * ey - oy * ex) / det;
      if (along < 0 || along >= 1 - 1e-6) continue;
      const across = (ox * dy - oy * dx) / det;
      if (across >= 0 && across <= 1) return false;
    }
    return true;
  }
  private inView(i: number, x: number, y: number, range: number, fov: number): number {
    const [dx, dy] = [x - this.x[i]!, y - this.y[i]!];
    const d = Math.hypot(dx, dy);
    if (d > range || (d > 0.5 && fov < 360 && angleBetween(this.gaze[i]!, (Math.atan2(dy, dx) * 180) / Math.PI) > fov / 2)) return -1;
    return d;
  }
  private canRead(i: number, s: Sign, fov: number): number {
    const d = this.inView(i, s.x, s.y, s.range_m, fov);
    if (d < 0 || angleBetween(s.angle_deg, bearing(s, { x: this.x[i]!, y: this.y[i]! })) > MIND.signReading) return -1;
    return this.sees(this.x[i]!, this.y[i]!, s.x, s.y) ? d : -1;
  }
  private remember(i: number, item: number) {
    const at = i * SLOTS;
    let k = 0;
    while (k < SLOTS - 1 && this.memory[at + k] !== item) k++;
    for (; k > 0; k--) this.memory[at + k] = this.memory[at + k - 1]!;
    this.memory[at] = item;
  }
  private knowsClosed = (i: number, node: number) => (this.closed[i]! >>> node) % 2 === 1;
  private learnClosed(i: number, node: number) { this.closed[i] = (this.closed[i]! | (1 << node)) >>> 0; }

  /** Metres to an exit by the ways this person does not know to be barred. */
  private metresTo(i: number, goal: number): readonly number[] {
    const barred = this.barred[i]!;
    if (!barred) return this.plan.toExit.get(goal)!;
    const key = `${goal},${barred}`;
    let metres = this.metres.get(key);
    if (!metres) this.metres.set(key, (metres = this.plan.distanceTo([goal], (edge) => (this.cuts[edge]! & barred) !== 0)));
    return metres;
  }
  private knowsBarred = (i: number, edge: number) => (this.cuts[edge]! & this.barred[i]!) !== 0;
  /** Whether a barrier this person knows of stands between them and a node at the end of their way. */
  private isCutOff(i: number, node: number): boolean {
    const other = node === this.to[i] ? this.from[i]! : this.to[i]!;
    const edge = this.plan.links[node]!.find((l) => l.to === other)?.edge;
    if (edge === undefined || !this.knowsBarred(i, edge)) return false;
    const n = this.plan.nodes[node]!;
    return this.corridors.some((c, k) => {
      if (!((this.cuts[edge]! & this.barred[i]!) >>> k & 1)) return false;
      const side = (x: number, y: number) => (c.x2 - c.x1) * (y - c.y1) - (c.y2 - c.y1) * (x - c.x1);
      return side(n.x, n.y) * side(this.x[i]!, this.y[i]!) < 0;
    });
  }

  /**
   * One look at the surroundings. Fills the working memory, notices closed exits, and returns the exit that what is in view
   * leads to: an open exit itself, else the one named by the nearest sign, else −1.
   */
  private look(i: number, fov: number): number {
    const visitor = this.kind[i] === TOURIST;
    let [exit, exitNear, named, namedNear] = [-1, Infinity, -1, Infinity];
    this.corridors.forEach((c, k) => {
      const [stands, known] = [(this.standing >>> k) & 1, (this.barred[i]! >>> k) & 1];
      if (stands !== known && this.inView(i, c.x, c.y, MIND.exitSight, fov) >= 0 && this.sees(this.x[i]!, this.y[i]!, c.x, c.y)) this.barred[i] = (this.barred[i]! ^ (1 << k)) >>> 0;
    });
    for (const o of this.openings) {
      const known = this.knowsClosed(i, o.node);
      if (known && !o.open) continue;
      const d = this.inView(i, o.x, o.y, MIND.exitSight, fov);
      if (d < 0 || (!visitor && o.open && !known) || !this.sees(this.x[i]!, this.y[i]!, o.x, o.y)) continue;
      if (!o.open) this.learnClosed(i, o.node);
      // It has been opened again.
      else if (known) this.closed[i] = (this.closed[i]! & ~(1 << o.node)) >>> 0;
      if (o.open && visitor && d < exitNear) [exit, exitNear] = [o.node, d];
    }
    if (!visitor) return -1;
    this.signs.forEach((s, k) => {
      const d = this.canRead(i, s, fov);
      if (d < 0) return;
      if (((this.read[i]! >>> k) & 1) === 0) {
        this.read[i] = (this.read[i]! | (1 << k)) >>> 0;
        this.readers[k]!++;
        this.readUntil[i] = this.time + SIM.reading;
      }
      this.remember(i, k);
      const goal = this.nodeOfExit.get(s.target_exit_id)!;
      if (!this.knowsClosed(i, goal) && d < namedNear && this.metresTo(i, goal)[this.to[i]!]! < Infinity) [named, namedNear] = [goal, d];
    });
    this.venue.landmarks.forEach((l, k) => { if (this.seesLandmark(i, k, fov)) this.remember(i, LANDMARK + k); });
    return exit >= 0 ? exit : named;
  }
  private seesLandmark(i: number, k: number, fov: number) {
    const l = this.venue.landmarks[k]!;
    return this.inView(i, l.x, l.y, SIM.landmarkNear + SIM.landmarkFar * l.visual_salience, fov) >= 0 && this.sees(this.x[i]!, this.y[i]!, l.x, l.y);
  }
  /** Someone who has read a sign looks all around for that one destination. */
  private findsAgain(i: number, goal: number) {
    const o = this.openings.find((e) => e.node === goal)!;
    if (this.inView(i, o.x, o.y, MIND.exitSight, 360) >= 0 && this.sees(this.x[i]!, this.y[i]!, o.x, o.y)) return true;
    return this.signs.some((s) => this.nodeOfExit.get(s.target_exit_id) === goal && this.canRead(i, s, 360) >= 0);
  }

  // ------------------------------------------------------------------------------------------------------------------ deciding

  private head(i: number, from: number, to: number) {
    this.from[i] = from;
    this.to[i] = to;
    this.best[i] = Infinity;
    this.bestAt[i] = this.time;
  }
  private go(i: number, next: number, guided: boolean, state = NAVIGATING) {
    const at = this.to[i]!;
    const { slots, toOpen, closed, links } = this.plan;
    const target = this.target[i]!;
    // The same rule as in the reference model: see there.
    if (closed.has(next)) this.wrong[i] = 1;
    else if (this.kind[i] !== TOURIST) { if (this.decisions[i]! > 0 && next === this.from[i]) this.wrong[i] = 1; }
    else {
      const metres = target >= 0 && !closed.has(target) ? this.metresTo(i, target) : toOpen;
      if (metres[next]! > metres[at]! + 1) this.wrong[i] = 1;
    }
    this.load[i]! += Math.min(10, slots(this.from[i]!, at, next) * (guided ? 0.5 : 1));
    this.decisions[i]!++;
    this.flow[at]![links[at]!.findIndex((l) => l.to === next)]!++;
    this.state[i] = state;
    this.head(i, at, next);
  }
  private towards(i: number, goal: number, at: number) {
    const metres = this.metresTo(i, goal);
    const cost = (l: { edge: number; to: number; length: number }) => (this.knowsBarred(i, l.edge) ? Infinity : l.length + metres[l.to]!);
    return this.plan.links[at]!.reduce((b, l) => (cost(l) < cost(b) ? l : b)).to;
  }
  private follow(i: number, goal: number) {
    this.target[i] = goal;
    this.recall[i] = 1;
    this.go(i, this.towards(i, goal, this.to[i]!), true);
  }

  private known(i: number, at: number) {
    const closed = new Set(this.openings.filter((o) => this.knowsClosed(i, o.node)).map((o) => o.node));
    let shut = 0n;
    if (this.barred[i]) this.cuts.forEach((_, edge) => { if (this.knowsBarred(i, edge)) shut |= 1n << BigInt(edge); });
    return knownWay(this.plan, this.routes, this.from[i]!, at, closed, this.kind[i] === ELDERLY, shut);
  }
  /** At a junction. */
  private decide(i: number) {
    const at = this.to[i]!;
    const { links, nodes } = this.plan;
    const seen = this.look(i, MIND.fieldOfView);
    if (this.kind[i] !== TOURIST) {
      let next = this.known(i, at);
      if (next < 0) {
        // Every way they know of is shut, as far as they know. One must have been opened since, so they try again.
        this.closed[i] = this.barred[i] = 0;
        next = this.known(i, at);
      }
      this.go(i, next < 0 ? this.from[i]! : next, true);
      return;
    }
    // Only places with a landmark in view are recognised when one comes back to them.
    if (this.venue.landmarks.some((_, k) => this.seesLandmark(i, k, 360))) this.visits[i * nodes.length + at]!++;
    if (this.target[i]! >= 0 && this.knowsClosed(i, this.target[i]!)) this.target[i] = -1;
    const target = this.target[i]!;
    if (target >= 0 && this.findsAgain(i, target)) return this.follow(i, target);
    if (seen >= 0) return this.follow(i, seen);
    if (links[at]!.length === 2) {
      // A bend, not a junction. There is nothing to decide, and nobody forgets where they are going.
      const on = links[at]!.find((l) => l.to !== this.from[i])!;
      if (!this.isShut(i, on)) return this.go(i, on.to, true, this.state[i]!);
    }
    if (target >= 0 && this.recall[i]! > 0) {
      this.recall[i]!--;
      const heading = bearing(nodes[this.from[i]!]!, nodes[at]!);
      const straight = links[at]!.find((l) => l.to !== this.from[i] && !this.isShut(i, l) && angleBetween(heading, bearing(nodes[at]!, nodes[l.to]!)) < STRAIGHT_DEG);
      if (straight) return this.go(i, straight.to, true);
    }
    this.state[i] = HESITATING;
    this.sweepLong[i] = (MIND.pause + MIND.pausePerWay * (links[at]!.length - 1)) * (0.7 + 0.6 * this.random());
    this.wait[i] = this.sweepLong[i]!;
    this.sweepFrom[i] = this.gaze[i]!;
    if (links[at]!.length > 2) this.paused[i] = 1;
  }
  private isShut = (i: number, l: { edge: number; to: number }) => (this.plan.exits.has(l.to) && this.knowsClosed(i, l.to)) || this.knowsBarred(i, l.edge);
  /** Looked everywhere and found nothing: after the crowd, or at random. */
  private guess(i: number) {
    const at = this.to[i]!;
    this.target[i] = -1;
    const options = this.plan.links[at]!.map((l, k) => ({ to: l.to, crowd: this.flow[at]![k]!, shut: this.isShut(i, l) })).filter((l) => !l.shut);
    // Shut in, as far as this person knows. The only thing left is to look again.
    if (!options.length) { this.closed[i] = this.barred[i] = 0; return this.go(i, this.from[i]!, false); }
    const onward = options.filter((l) => l.to !== this.from[i]);
    const pool = onward.length ? onward : options;
    const crowd = pool.reduce((b, l) => (l.crowd > b.crowd ? l : b));
    if (this.random() < MIND.herding && crowd.crowd > 0.5) return this.go(i, crowd.to, false, HERDING);
    const weight = (to: number) => 1 / (1 + this.visits[i * this.plan.nodes.length + to]!);
    let pick = this.random() * pool.reduce((s, l) => s + weight(l.to), 0);
    this.go(i, (pool.find((l) => (pick -= weight(l.to)) < 0) ?? pool.at(-1)!).to, false);
  }
  /** The alarm has sunk in. Nobody walks to a junction behind them first when the better way starts at the other end. */
  private setOff(i: number) {
    this.state[i] = NAVIGATING;
    this.bestAt[i] = this.time;
    const seen = this.look(i, 360);
    if (this.kind[i] === TOURIST) { if (seen >= 0) this.adopt(i, seen); return; }
    this.nearestKnown(i);
  }
  /** Sets out from the end of the way that is nearer to an exit this person believes in. */
  private nearestKnown(i: number) {
    const goals = this.openings.filter((o) => !this.knowsClosed(i, o.node) && !(this.kind[i] === ELDERLY && this.plan.exits.get(o.node)!.kind === "escalator"));
    this.nearerEnd(i, (node) => Math.min(...goals.map((o) => this.metresTo(i, o.node)[node]!)));
  }
  /** Takes the end of the way from which it is shorter, counting the metres to get there. */
  private nearerEnd(i: number, metres: (node: number) => number) {
    const [from, to] = [this.from[i]!, this.to[i]!];
    if (this.plan.exits.has(from)) return;
    const via = (node: number) => (this.isCutOff(i, node) ? Infinity : this.nav.distance(this.fieldTo(node), this.x[i]!, this.y[i]!) + metres(node));
    if (via(from) + 1 < via(to)) this.head(i, to, from);
  }
  private adopt(i: number, goal: number) {
    this.target[i] = goal;
    this.recall[i] = 1;
    this.state[i] = NAVIGATING;
    this.nearerEnd(i, (node) => this.metresTo(i, goal)[node]!);
  }
  private turnBack(i: number) {
    this.wrong[i] = 1;
    this.target[i] = -1;
    this.state[i] = NAVIGATING;
    this.head(i, this.to[i]!, this.from[i]!);
  }

  /** A barrier has come into view. Whoever has no use for the way ahead any more turns round here, and not only at its end. */
  private thinkAgain(i: number) {
    const [from, to] = [this.from[i]!, this.to[i]!];
    if (this.isCutOff(i, to)) return this.turnBack(i);
    const goal = this.target[i]!;
    if (this.kind[i] === TOURIST && goal < 0) {
      if (!this.plan.exits.has(to) && this.plan.links[to]!.every((l) => l.to === from || this.isShut(i, l))) this.turnBack(i);
      return;
    }
    if (goal >= 0) this.nearerEnd(i, (node) => this.metresTo(i, goal)[node]!);
    else this.nearestKnown(i);
    if (this.to[i] === from) this.wrong[i] = 1;
  }
  private think(i: number) {
    const state = this.state[i]!;
    if (state === WAITING) { if (this.wait[i]! <= 0) this.setOff(i); return; }
    if (state === HESITATING) { if (this.wait[i]! <= 0) this.guess(i); return; }
    const to = this.to[i]!;
    if (this.barred[i] && this.isCutOff(i, to)) return this.turnBack(i);
    const left = this.nav.distance(this.fieldTo(to), this.x[i]!, this.y[i]!);
    if (this.plan.exits.has(to)) {
      if (this.plan.closed.has(to) && left < 1.8) this.learnClosed(i, to);
      if (this.knowsClosed(i, to)) return this.turnBack(i);
    } else if (left < this.arrive[to]!) return this.decide(i);
    if (left < this.best[i]! - 0.3) [this.best[i], this.bestAt[i]] = [left, this.time];
  }
  private perceive(i: number) {
    const state = this.state[i]!;
    if (state === WAITING) return;
    const before = this.barred[i]!;
    const seen = this.look(i, MIND.fieldOfView);
    if (this.barred[i]! & ~before && state !== HESITATING) this.thinkAgain(i);
    if (this.kind[i] !== TOURIST || seen < 0) return;
    if (state === HESITATING) return this.follow(i, seen);
    if (this.target[i]! >= 0 || this.plan.exits.has(this.to[i]!)) return;
    // Walking on a guess, and now there is something to go by. It may lie behind.
    this.adopt(i, seen);
  }

  // -------------------------------------------------------------------------------------------------------------------- moving

  private steer(i: number) {
    const state = this.state[i]!;
    if (state === WAITING || state === HESITATING) { this.dx[i] = this.dy[i] = 0; return; }
    const field = this.fieldTo(this.to[i]!);
    const door = this.plan.exits.has(this.to[i]!) && this.nav.distance(field, this.x[i]!, this.y[i]!) < 1.5 ? this.openings.find((o) => o.node === this.to[i])! : null;
    if (door) {
      // The last steps: straight out, and off the door frame.
      const [ox, oy] = [this.x[i]! - door.x, this.y[i]! - door.y];
      const side = ox * -door.ny + oy * door.nx;
      const shift = Math.max(-door.half + 0.45, Math.min(door.half - 0.45, side)) - side;
      const [tx, ty] = [door.nx + shift * -door.ny, door.ny + shift * door.nx];
      const n = Math.hypot(tx, ty);
      [this.near.x, this.near.y] = [tx / n, ty / n];
    } else this.nav.direction(field, this.x[i]!, this.y[i]!, this.near);
    // Held up for a while: try a step to the side.
    if (this.time - this.bestAt[i]! > 6) {
      const a = (this.random() - 0.5) * 2.4;
      [this.near.x, this.near.y] = [this.near.x * Math.cos(a) - this.near.y * Math.sin(a), this.near.x * Math.sin(a) + this.near.y * Math.cos(a)];
    }
    const pace = this.pace[i]! * (this.readUntil[i]! > this.time ? SIM.readingPace : 1);
    this.dx[i] = this.near.x * pace;
    this.dy[i] = this.near.y * pace;
  }

  step() {
    const { x, y, vx, vy, present, radius, kind, force, near, count } = this;
    const dt = SIM.step;
    this.time += dt;
    this.steps++;
    this.hash.rebuild(x, y, present);
    const fade = Math.pow(0.5, dt / SIM.crowdMemory);
    for (const f of this.flow) for (let k = 0; k < f.length; k++) f[k]! *= fade;

    for (let i = 0; i < count; i++) {
      if (!present[i]) continue;
      if (this.wait[i]! > 0) this.wait[i]! -= dt;
      // Everyone gets their turn, but not all in the same step.
      if ((this.steps + i) % SIM.look === 0) this.perceive(i);
      if ((this.steps + i) % SIM.think === 0) this.think(i);
      if ((this.steps + i) % SIM.steer === 0) this.steer(i);
      if (this.state[i] === HESITATING) this.gaze[i] = (this.sweepFrom[i]! + 360 * (1 - Math.max(0, this.wait[i]!) / this.sweepLong[i]!)) % 360;
      else if (this.dx[i] || this.dy[i]) {
        const want = (Math.atan2(this.dy[i]!, this.dx[i]!) * 180) / Math.PI;
        const turn = ((want - this.gaze[i]! + 540) % 360) - 180;
        this.gaze[i] = (this.gaze[i]! + turn * Math.min(1, dt * 5) + 360) % 360;
      }
    }

    const { fx, fy } = this.sums;
    for (let i = 0; i < count; i++) {
      if (!present[i]) continue;
      const [px, py, r] = [x[i]!, y[i]!, radius[i]!];
      const [gx, gy] = [Math.cos(rad(this.gaze[i]!)), Math.sin(rad(this.gaze[i]!))];
      let ax = (FORCE.mass * (this.dx[i]! - vx[i]!)) / FORCE.relaxation;
      let ay = (FORCE.mass * (this.dy[i]! - vy[i]!)) / FORCE.relaxation;
      const comfort = kind[i] === ELDERLY ? SIM.comfort : 0;
      this.hash.around(px, py, (j) => {
        if (j === i) return;
        const [ex, ey] = [px - x[j]!, py - y[j]!];
        const d2 = ex * ex + ey * ey;
        const radii = r + radius[j]!;
        if (d2 > (radii + comfort + SIM.reach) ** 2) return;
        const d = Math.sqrt(d2) || 1e-6;
        const [nx, ny] = [ex / d, ey / d];
        contactForce(d, radii, nx, ny, vx[j]! - vx[i]!, vy[j]! - vy[i]!, attention(-(nx * gx + ny * gy)) * Math.exp(comfort / FORCE.range), force);
        ax += force.x;
        ay += force.y;
      });
      const list = this.wallsNear[Math.min(this.wallsNear.length - 1, Math.max(0, Math.floor(py / SIM.hashCell) * this.wallCols + Math.min(this.wallCols - 1, Math.floor(px / SIM.hashCell))))]!;
      for (const k of list) {
        const wall = this.solid[k]!;
        const d = Math.max(1e-6, pointToWall(px, py, wall, near));
        const gap = r + wall.thickness / 2;
        if (d > gap + SIM.reach) continue;
        contactForce(d, gap, (px - near.x) / d, (py - near.y) / d, -vx[i]!, -vy[i]!, 1, force);
        ax += force.x;
        ay += force.y;
      }
      fx[i] = ax;
      fy[i] = ay;
    }

    for (let i = 0; i < count; i++) {
      if (!present[i]) continue;
      vx[i]! += (fx[i]! / FORCE.mass) * dt;
      vy[i]! += (fy[i]! / FORCE.mass) * dt;
      const speed = Math.hypot(vx[i]!, vy[i]!);
      const most = 1.3 * this.pace[i]!;
      if (speed > most) { vx[i]! *= most / speed; vy[i]! *= most / speed; }
      x[i]! += vx[i]! * dt;
      y[i]! += vy[i]! * dt;
      for (const o of this.openings) {
        if (!o.open) continue;
        const [ox, oy] = [x[i]! - o.x, y[i]! - o.y];
        const beyond = ox * o.nx + oy * o.ny;
        if (beyond > -0.05 && beyond < 1.5 && Math.abs(ox * o.ny - oy * o.nx) < o.half) { this.leave(i, o.node); break; }
      }
    }
    if (this.steps % 30 === 0) {
      this.density.update(x, y, present);
      if (this.density.peak > this.peak) this.peak = this.density.peak;
    }
    if (Math.floor(this.time / 5) >= this.series.length) this.sample();
  }
  private readonly sums = { fx: new Float64Array(2000), fy: new Float64Array(2000) };

  private leave(i: number, node: number) {
    this.leftBy[this.plan.exits.get(node)!.id]!++;
    this.present[i] = 0;
    this.state[i] = OUT;
    this.out++;
    this.leaving.push(this.time);
    if (this.t95 === null && this.out >= Math.ceil(this.count * 0.95)) this.t95 = this.time;
  }
  private sample() { this.series.push({ t: this.series.length * 5, peak: this.density.peak, evacuated_pct: (100 * this.out) / this.count }); }

  get done() { return this.out === this.count || this.time >= SIM.limit; }

  // ----------------------------------------------------------------------------------------------------------------- reporting

  telemetry(): Telemetry {
    const pct = (n: number) => (100 * n) / this.count;
    let [wrong, paused, hesitating, herding, load, deciders] = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < this.count; i++) {
      wrong += this.wrong[i]!;
      paused += this.paused[i]!;
      if (this.state[i] === HESITATING) hesitating++;
      if (this.state[i] === HERDING) herding++;
      if (this.decisions[i]) { load += this.load[i]! / this.decisions[i]!; deciders++; }
    }
    // Once a fifth is out: the rest at the pace of the last fifteen seconds.
    let projected: number | null = null;
    if (this.t95 === null && this.out >= this.count * 0.2) {
      const recent = this.leaving.filter((t) => t > this.time - 15).length / 15;
      if (recent > 0) projected = this.time + (this.count * 0.95 - this.out) / recent;
    }
    return {
      time: this.time, people: this.count, out: this.out, outPct: pct(this.out), t95: this.t95, projected, meanEvac: this.leaving.length ? this.leaving.reduce((s, t) => s + t, 0) / this.leaving.length : null,
      density: this.density.peak, peak: this.peak, wrongPct: pct(wrong), pausedPct: pct(paused), hesitating, herding, load: deciders ? load / deciders : 0, done: this.done,
    };
  }
  stateOf(i: number): AgentState {
    const state = STATES[this.state[i]!]!;
    return state === "NAVIGATING" && this.readUntil[i]! > this.time ? "SCANNING_SIGNAGE" : state;
  }
  portrait(i: number): Portrait {
    const exitName = (node: number) => this.plan.exits.get(node)?.label ?? null;
    const memory: Remembered[] = [];
    for (let k = 0; k < SLOTS; k++) {
      const item = this.memory[i * SLOTS + k]!;
      if (item < 0) continue;
      if (item >= LANDMARK) { const l = this.venue.landmarks[item - LANDMARK]!; memory.push({ kind: "landmark", id: l.id, name: l.name }); }
      else { const s = this.signs[item]!; memory.push({ kind: "sign", id: s.id, name: s.label }); }
    }
    const heading = this.to[i]!;
    return {
      index: i, kind: KINDS[this.kind[i]!]!, state: this.stateOf(i), x: this.x[i]!, y: this.y[i]!, gaze: this.gaze[i]!, speed: Math.hypot(this.vx[i]!, this.vy[i]!), density: this.density.at(this.x[i]!, this.y[i]!), memory,
      target: exitName(this.target[i]! >= 0 ? this.target[i]! : heading), load: this.decisions[i] ? this.load[i]! / this.decisions[i]! : 0, decisions: this.decisions[i]!, wrong: this.wrong[i] === 1,
      knowsClosed: [...this.openings.filter((o) => this.knowsClosed(i, o.node)).map((o) => exitName(o.node)!), ...this.corridors.filter((_, k) => (this.barred[i]! >>> k) & 1).map((c) => c.label)],
    };
  }
}
