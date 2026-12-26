import type { Point } from "@/lib/venue/types";
import type { Inset } from "./types";

type View = { scale: number; x: number; y: number };
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** Screen = world × scale + offset. Moves glide towards a goal, and a flick keeps going until friction stops it. */
export class Camera {
  view: View = { scale: 1, x: 0, y: 0 };
  private goal: View = { scale: 1, x: 0, y: 0 };
  private speed = { x: 0, y: 0 };
  private limits = { low: 1, high: 40 };

  toScreen = (p: Point): Point => ({ x: p.x * this.view.scale + this.view.x, y: p.y * this.view.scale + this.view.y });
  toWorld = (p: Point): Point => ({ x: (p.x - this.view.x) / this.view.scale, y: (p.y - this.view.y) / this.view.scale });

  fit(world: { w: number; h: number }, screen: { w: number; h: number }, inset: Inset, jump: boolean) {
    const [w, h] = [Math.max(80, screen.w - inset.left - inset.right), Math.max(80, screen.h - inset.top - inset.bottom)];
    const scale = Math.min(w / world.w, h / world.h);
    this.limits = { low: scale * 0.6, high: Math.max(24, scale * 6) };
    this.goal = { scale, x: inset.left + (w - world.w * scale) / 2, y: inset.top + (h - world.h * scale) / 2 };
    this.speed = { x: 0, y: 0 };
    if (jump) this.view = { ...this.goal };
  }
  /** Brings a point to the middle of the free area, near enough to see what is around it. */
  focus(p: Point, screen: { w: number; h: number }, inset: Inset) {
    const scale = clamp(Math.max(this.view.scale, this.limits.low * 3), this.limits.low, this.limits.high);
    this.speed = { x: 0, y: 0 };
    this.goal = { scale, x: (screen.w + inset.left - inset.right) / 2 - p.x * scale, y: (screen.h + inset.top - inset.bottom) / 2 - p.y * scale };
  }
  /** Keeps a moving point near the middle of the free area. */
  track(p: Point, screen: { w: number; h: number }, inset: Inset) {
    const { scale } = this.goal;
    this.speed = { x: 0, y: 0 };
    this.goal = { scale, x: (screen.w + inset.left - inset.right) / 2 - p.x * scale, y: (screen.h + inset.top - inset.bottom) / 2 - p.y * scale };
  }
  zoom(factor: number, at: Point, jump = false) {
    const scale = clamp(this.goal.scale * factor, this.limits.low, this.limits.high);
    const k = scale / this.goal.scale;
    this.goal = { scale, x: at.x - (at.x - this.goal.x) * k, y: at.y - (at.y - this.goal.y) * k };
    if (jump) this.view = { ...this.goal };
  }
  drag(dx: number, dy: number) {
    this.view = { ...this.view, x: this.view.x + dx, y: this.view.y + dy };
    this.goal = { ...this.view };
    this.speed = { x: 0, y: 0 };
  }
  pan(dx: number, dy: number) {
    this.goal = { ...this.goal, x: this.goal.x + dx, y: this.goal.y + dy };
  }
  /** Pixels per second at the moment of letting go. */
  release(vx: number, vy: number) {
    this.speed = { x: vx, y: vy };
  }
  /** Returns whether anything still moves. */
  step(dt: number, calm: boolean): boolean {
    if (calm) { this.view = { ...this.goal }; return false; }
    if (Math.hypot(this.speed.x, this.speed.y) > 8) {
      this.goal = { ...this.goal, x: this.goal.x + this.speed.x * dt, y: this.goal.y + this.speed.y * dt };
      this.view = { ...this.view, x: this.view.x + this.speed.x * dt, y: this.view.y + this.speed.y * dt };
      const friction = Math.exp(-4.5 * dt);
      this.speed = { x: this.speed.x * friction, y: this.speed.y * friction };
    }
    const ease = 1 - Math.exp(-11 * dt);
    const next = { scale: this.view.scale + (this.goal.scale - this.view.scale) * ease, x: this.view.x + (this.goal.x - this.view.x) * ease, y: this.view.y + (this.goal.y - this.view.y) * ease };
    const moving = Math.abs(next.x - this.goal.x) + Math.abs(next.y - this.goal.y) > 0.3 || Math.abs(next.scale / this.goal.scale - 1) > 0.0005 || Math.hypot(this.speed.x, this.speed.y) > 8;
    this.view = moving ? next : { ...this.goal };
    return moving;
  }
}
