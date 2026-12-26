import { FORCE, SIM } from "./constants";

/**
 * The force that something at a distance puts on a person, after Helbing, Farkas and Vicsek (2000):
 *   { A e^((r − d)/B) + k g(r − d) } n + κ g(r − d) Δv t
 * n points from the other to the person, r is the sum of the radii, and g(z) is z when bodies touch and 0 otherwise.
 * vx and vy are the velocity of the other minus that of the person. weight scales the repulsion that comes from seeing.
 */
export function contactForce(distance: number, radii: number, nx: number, ny: number, vx: number, vy: number, weight: number, out: { x: number; y: number }) {
  const overlap = Math.min(SIM.mostOverlap, Math.max(0, radii - distance));
  const push = weight * FORCE.repulsion * Math.exp(Math.min(radii - distance, SIM.mostOverlap) / FORCE.range) + FORCE.body * overlap;
  const [tx, ty] = [-ny, nx];
  const drag = Math.min(SIM.mostFriction, FORCE.friction * overlap) * (vx * tx + vy * ty);
  out.x = push * nx + drag * tx;
  out.y = push * ny + drag * ty;
}

/** 1 for what is straight ahead, SIM.behind for what is straight behind. cos is between the gaze and the direction to the other. */
export const attention = (cos: number) => SIM.behind + ((1 - SIM.behind) * (1 + cos)) / 2;
