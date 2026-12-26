import type { Point, Wall } from "./types";

const EPS = 1e-9;
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const bearing = (from: Point, to: Point) => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
/** The unsigned angle between two directions, 0 to 180. */
export function angleBetween(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** How far along a ray (unit direction) a wall's centre line is met, or null. Parallel walls are never met. */
export function rayHit(origin: Point, dx: number, dy: number, wall: Pick<Wall, "x1" | "y1" | "x2" | "y2">): number | null {
  const ex = wall.x2 - wall.x1;
  const ey = wall.y2 - wall.y1;
  const det = dx * ey - dy * ex;
  if (Math.abs(det) < EPS) return null;
  const ox = wall.x1 - origin.x;
  const oy = wall.y1 - origin.y;
  const along = (ox * ey - oy * ex) / det;
  const across = (ox * dy - oy * dx) / det;
  return along >= 0 && across >= -EPS && across <= 1 + EPS ? along : null;
}

export const blocksSight = (wall: Wall) => wall.kind !== "counter";

/** True when nothing opaque stands between two points. */
export function canSee(from: Point, to: Point, walls: readonly Wall[]): boolean {
  const reach = distance(from, to);
  if (reach < EPS) return true;
  const dx = (to.x - from.x) / reach;
  const dy = (to.y - from.y) / reach;
  return walls.every((w) => {
    if (!blocksSight(w)) return true;
    const hit = rayHit(from, dx, dy, w);
    return hit === null || hit >= reach - 1e-6;
  });
}

/** The part of a view cone that is not hidden behind walls, as a polygon that starts at the eye. */
export function visibleCone(origin: Point, centreDeg: number, fovDeg: number, range: number, walls: readonly Wall[], stepDeg = 1): Point[] {
  const opaque = walls.filter(blocksSight);
  const rays = Math.max(2, Math.ceil(fovDeg / stepDeg));
  const polygon: Point[] = [origin];
  for (let i = 0; i <= rays; i++) {
    const a = rad(centreDeg - fovDeg / 2 + (fovDeg * i) / rays);
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    let reach = range;
    for (const wall of opaque) {
      const hit = rayHit(origin, dx, dy, wall);
      if (hit !== null && hit < reach) reach = hit;
    }
    polygon.push({ x: origin.x + dx * reach, y: origin.y + dy * reach });
  }
  return polygon;
}

function pointToSegment(p: Point, a: Point, b: Point) {
  const [ex, ey] = [b.x - a.x, b.y - a.y];
  const length2 = ex * ex + ey * ey;
  const t = length2 < EPS ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / length2));
  return Math.hypot(p.x - a.x - t * ex, p.y - a.y - t * ey);
}

/** The free space between a straight walk and the face of a wall. Zero or less means they touch. */
export function clearance(a: Point, b: Point, wall: Wall): number {
  const [w1, w2] = [{ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }];
  const length = distance(a, b);
  if (length > EPS) {
    const hit = rayHit(a, (b.x - a.x) / length, (b.y - a.y) / length, wall);
    if (hit !== null && hit <= length) return -wall.thickness / 2;
  }
  return Math.min(pointToSegment(a, w1, w2), pointToSegment(b, w1, w2), pointToSegment(w1, a, b), pointToSegment(w2, a, b)) - wall.thickness / 2;
}
