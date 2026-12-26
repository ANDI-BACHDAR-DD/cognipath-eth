import type { Exit, Point, Space, Wall } from "../venue/types";
import { SIM } from "./constants";

const FAR = 1e9;
const BODY = 0.3;

export function pointToWall(x: number, y: number, w: Pick<Wall, "x1" | "y1" | "x2" | "y2">, out: { x: number; y: number }) {
  const [ex, ey] = [w.x2 - w.x1, w.y2 - w.y1];
  const l2 = ex * ex + ey * ey;
  const t = l2 ? Math.max(0, Math.min(1, ((x - w.x1) * ex + (y - w.y1) * ey) / l2)) : 0;
  out.x = w.x1 + t * ex;
  out.y = w.y1 + t * ey;
  return Math.hypot(x - out.x, y - out.y);
}
/** The two ends of an exit's opening. */
export function openingOf(e: Exit): { a: Point; b: Point } {
  const half = e.width / 2;
  return e.outward_deg % 180 === 0 ? { a: { x: e.x, y: e.y - half }, b: { x: e.x, y: e.y + half } } : { a: { x: e.x - half, y: e.y }, b: { x: e.x + half, y: e.y } };
}

/** Where people can stand, and how far it is from everywhere to a goal, around all obstacles. */
export class NavField {
  readonly cols: number;
  readonly rows: number;
  readonly free: Uint8Array;
  private readonly h = SIM.navCell;

  /** inside is any point where people can be. What cannot be reached from there, like the core of a pillar, is not free. */
  constructor(width: number, height: number, spaces: readonly Space[], walls: readonly Wall[], inside: Point) {
    this.cols = Math.ceil(width / this.h);
    this.rows = Math.ceil(height / this.h);
    this.free = new Uint8Array(this.cols * this.rows);
    const centre = (i: number) => (i + 0.5) * this.h;
    for (const s of spaces) for (let j = Math.floor(s.y / this.h); centre(j) < s.y + s.h && j < this.rows; j++) for (let i = Math.floor(s.x / this.h); centre(i) < s.x + s.w && i < this.cols; i++) {
      if (centre(i) > s.x && centre(j) > s.y) this.free[j * this.cols + i] = 1;
    }
    const near = { x: 0, y: 0 };
    for (const w of walls) {
      const reach = w.thickness / 2 + BODY;
      const cell = (v: number, most: number) => Math.min(most, Math.max(0, Math.floor(v / this.h)));
      for (let j = cell(Math.min(w.y1, w.y2) - reach, this.rows - 1); j <= cell(Math.max(w.y1, w.y2) + reach, this.rows - 1); j++) {
        for (let i = cell(Math.min(w.x1, w.x2) - reach, this.cols - 1); i <= cell(Math.max(w.x1, w.x2) + reach, this.cols - 1); i++) {
          if (pointToWall(centre(i), centre(j), w, near) < reach) this.free[j * this.cols + i] = 0;
        }
      }
    }
    const reached = new Uint8Array(this.free.length);
    const queue = [this.at(inside.x, inside.y)];
    reached[queue[0]!] = 1;
    for (let c = queue.pop(); c !== undefined; c = queue.pop()) for (const next of [c - 1, c + 1, c - this.cols, c + this.cols]) {
      if (this.free[next] && !reached[next]) { reached[next] = 1; queue.push(next); }
    }
    this.free.set(reached);
  }
  private at(x: number, y: number) {
    const i = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.h)));
    const j = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.h)));
    return j * this.cols + i;
  }
  isFree = (x: number, y: number) => x >= 0 && y >= 0 && x < this.cols * this.h && y < this.rows * this.h && this.free[this.at(x, y)] === 1;
  distance = (field: Float32Array, x: number, y: number) => field[this.at(x, y)]!;

  toPoint = (p: Point, radius = 0.8) => this.solve((x, y) => Math.hypot(x - p.x, y - p.y) <= radius);
  toExit(e: Exit) {
    const { a, b } = openingOf(e);
    const near = { x: 0, y: 0 };
    return this.solve((x, y) => pointToWall(x, y, { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, near) <= 0.6);
  }

  /** The eikonal equation |∇d| = 1 by fast sweeping, so paths are straight and not made of eight directions. */
  private solve(isGoal: (x: number, y: number) => boolean): Float32Array {
    const { cols, rows, free, h } = this;
    const d = new Float32Array(cols * rows).fill(FAR);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (free[j * cols + i] && isGoal((i + 0.5) * h, (j + 0.5) * h)) d[j * cols + i] = 0;
    for (let round = 0; round < 60; round++) {
      let change = 0;
      for (let sweep = 0; sweep < 4; sweep++) {
        const [right, down] = [sweep === 0 || sweep === 3, sweep < 2];
        for (let jj = 0; jj < rows; jj++) {
          const j = down ? jj : rows - 1 - jj;
          for (let ii = 0; ii < cols; ii++) {
            const i = right ? ii : cols - 1 - ii;
            const c = j * cols + i;
            if (!free[c]) continue;
            const a = Math.min(i > 0 ? d[c - 1]! : FAR, i < cols - 1 ? d[c + 1]! : FAR);
            const b = Math.min(j > 0 ? d[c - cols]! : FAR, j < rows - 1 ? d[c + cols]! : FAR);
            if (a >= FAR && b >= FAR) continue;
            const next = Math.abs(a - b) >= h ? Math.min(a, b) + h : (a + b + Math.sqrt(2 * h * h - (a - b) ** 2)) / 2;
            if (next < d[c]! - 1e-4) { change = Math.max(change, d[c]! - next); d[c] = next; }
          }
        }
      }
      if (change < 1e-3) break;
    }
    return d;
  }

  /** Writes the unit direction of the shortest way into out. */
  direction(field: Float32Array, x: number, y: number, out: { x: number; y: number }) {
    const { cols, rows, h } = this;
    const [fx, fy] = [x / h - 0.5, y / h - 0.5];
    const [i0, j0] = [Math.floor(fx), Math.floor(fy)];
    let [gx, gy] = [0, 0];
    for (let dj = 0; dj <= 1; dj++) for (let di = 0; di <= 1; di++) {
      const [i, j] = [i0 + di, j0 + dj];
      if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
      const c = j * cols + i;
      const here = field[c]!;
      if (here >= FAR) continue;
      const weight = (di ? fx - i0 : 1 - fx + i0) * (dj ? fy - j0 : 1 - fy + j0);
      const [l, r] = [i > 0 ? field[c - 1]! : FAR, i < cols - 1 ? field[c + 1]! : FAR];
      const [u, v] = [j > 0 ? field[c - cols]! : FAR, j < rows - 1 ? field[c + cols]! : FAR];
      const sx = l < r ? (l < here ? l - here : 0) : r < here ? here - r : 0;
      const sy = u < v ? (u < here ? u - here : 0) : v < here ? here - v : 0;
      const n = Math.hypot(sx, sy);
      if (n > 0) { gx += (weight * sx) / n; gy += (weight * sy) / n; }
    }
    let n = Math.hypot(gx, gy);
    if (n < 1e-3) {
      // Pushed against a wall, or on a ridge: make for the best cell nearby.
      let best = FAR;
      for (let j = Math.max(0, j0 - 3); j <= Math.min(rows - 1, j0 + 4); j++) for (let i = Math.max(0, i0 - 3); i <= Math.min(cols - 1, i0 + 4); i++) {
        const value = field[j * cols + i]! + Math.hypot((i + 0.5) * h - x, (j + 0.5) * h - y);
        if (value < best) { best = value; gx = (i + 0.5) * h - x; gy = (j + 0.5) * h - y; }
      }
      n = Math.hypot(gx, gy);
    }
    out.x = n ? gx / n : 0;
    out.y = n ? gy / n : 0;
  }
}
