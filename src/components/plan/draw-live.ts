import { densityColor } from "@/lib/los";
import { KINDS, STATES } from "@/lib/sim/constants";
import type { Simulation } from "@/lib/sim/engine";
import { rad, visibleCone } from "@/lib/venue/geometry";
import type { Wall } from "@/lib/venue/types";
import type { Camera } from "./camera";
import type { Shapes } from "./draw";
import type { Layers } from "./types";

const TONE = { commuter: "34 211 238", tourist: "167 139 250", elderly: "251 191 36", lost: "251 113 133" } as const;
type Tone = keyof typeof TONE;
const HESITATING = STATES.indexOf("HESITATING");
const FOV = 120;
/** How far the followed person's view is drawn. */
const SIGHT = 40;

/** A soft light with a bright core, drawn once per colour and then stamped. */
function sprite(tone: string): HTMLCanvasElement {
  const el = document.createElement("canvas");
  el.width = el.height = 64;
  const ctx = el.getContext("2d")!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, `rgb(${tone} / 1)`);
  glow.addColorStop(0.3, `rgb(${tone} / 0.95)`);
  glow.addColorStop(0.38, `rgb(${tone} / 0.3)`);
  glow.addColorStop(1, `rgb(${tone} / 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return el;
}
export type Painter = { sprites: Record<Tone, HTMLCanvasElement>; heat: HTMLCanvasElement };
export const createPainter = (): Painter => ({ sprites: { commuter: sprite(TONE.commuter), tourist: sprite(TONE.tourist), elderly: sprite(TONE.elderly), lost: sprite(TONE.lost) }, heat: document.createElement("canvas") });

const RAMP = Array.from({ length: 101 }, (_, i) => /rgb\((\d+) (\d+) (\d+)/.exec(densityColor(i / 20))!.slice(1).map(Number) as [number, number, number]);
/** One pixel per square metre. The canvas smooths it when it is enlarged. */
export function paintHeat(painter: Painter, simulation: Simulation) {
  const { cols, rows, values } = simulation.density;
  const { heat } = painter;
  if (heat.width !== cols || heat.height !== rows) { heat.width = cols; heat.height = rows; }
  const ctx = heat.getContext("2d")!;
  const image = ctx.createImageData(cols, rows);
  values.forEach((v, i) => {
    const [r, g, b] = RAMP[Math.min(100, Math.round(v * 20))]!;
    image.data.set([r, g, b, 205 * Math.min(1, Math.max(0, (v - 0.1) / 0.8))], i * 4);
  });
  ctx.putImageData(image, 0, 0);
}

type LiveFrame = { simulation: Simulation; painter: Painter; camera: Camera; layers: Layers; shapes: Shapes; walls: readonly Wall[]; size: { w: number; h: number }; dpr: number; follow: number | null; now: number };

export function drawLive(ctx: CanvasRenderingContext2D, f: LiveFrame) {
  const { simulation: sim, camera, layers, size, dpr, painter } = f;
  const { scale, x, y } = camera.view;
  const inMetres = () => ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * x, dpr * y);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size.w, size.h);

  if (layers.heat) {
    inMetres();
    ctx.save();
    ctx.clip(f.shapes.floor);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(painter.heat, 0, 0, sim.density.cols, sim.density.rows);
    ctx.restore();
  }
  const cone = (i: number, reach: number, step: number) => {
    const path = new Path2D();
    visibleCone({ x: sim.x[i]!, y: sim.y[i]! }, sim.gaze[i]!, FOV, reach, f.walls, step).forEach((p, k) => (k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
    path.closePath();
    return path;
  };
  if (layers.gaze) {
    // Only people who stand and look around. Everyone's view at once would be a fog.
    inMetres();
    ctx.fillStyle = "rgb(251 113 133 / 0.13)";
    for (let i = 0, drawn = 0; i < sim.count && drawn < 60; i++) if (sim.present[i] && sim.state[i] === HESITATING && i !== f.follow) { ctx.fill(cone(i, 9, 10)); drawn++; }
  }

  const followed = f.follow !== null && sim.present[f.follow] ? f.follow : null;
  if (followed !== null) {
    // The rest of the building falls into the dark. What stays lit is what this person can see.
    inMetres();
    const view = cone(followed, SIGHT, 1);
    const dark = new Path2D();
    dark.rect(-x / scale, -y / scale, size.w / scale, size.h / scale);
    dark.addPath(view);
    ctx.fillStyle = "rgb(4 6 10 / 0.6)";
    ctx.fill(dark, "evenodd");
    const [cx, cy] = [sim.x[followed]!, sim.y[followed]!];
    const beam = ctx.createRadialGradient(cx, cy, 0, cx, cy, SIGHT);
    beam.addColorStop(0, "rgb(56 189 248 / 0.3)");
    beam.addColorStop(1, "rgb(56 189 248 / 0.04)");
    ctx.fillStyle = beam;
    ctx.fill(view);
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = "rgb(125 211 252 / 0.55)";
    ctx.stroke(view);
  }
  if (!layers.agents && followed === null) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pulse = 1 + 0.35 * Math.sin(f.now / 160);
  // Seen from afar a person is a light. Close up it is a body with a direction.
  const close = scale > 13;
  for (let i = 0; i < sim.count; i++) {
    if (!sim.present[i] || (!layers.agents && i !== followed)) continue;
    const [sx, sy] = [sim.x[i]! * scale + x, sim.y[i]! * scale + y];
    if (sx < -20 || sy < -20 || sx > size.w + 20 || sy > size.h + 20) continue;
    const lost = sim.state[i] === HESITATING;
    const tone: Tone = lost ? "lost" : KINDS[sim.kind[i]!]!;
    const core = Math.max(1.9, sim.radius[i]! * scale) * (lost && !close ? pulse : 1);
    if (!close) {
      const s = (core / 0.33) * 2;
      ctx.drawImage(painter.sprites[tone], sx - s / 2, sy - s / 2, s, s);
      continue;
    }
    const a = rad(sim.gaze[i]!);
    ctx.fillStyle = `rgb(${TONE[tone]})`;
    ctx.beginPath();
    ctx.arc(sx, sy, core, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgb(6 8 13 / 0.75)";
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * core * 0.5, sy + Math.sin(a) * core * 0.5, core * 0.33, 0, Math.PI * 2);
    ctx.fill();
  }
  if (followed !== null) {
    const [sx, sy] = [sim.x[followed]! * scale + x, sim.y[followed]! * scale + y];
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(8, sim.radius[followed]! * scale + 5), 0, Math.PI * 2);
    ctx.stroke();
  }
}
