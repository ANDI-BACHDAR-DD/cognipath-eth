import type { Corridor } from "@/lib/closures";
import { densityColor } from "@/lib/los";
import type { Route } from "@/lib/routes";
import { rad, visibleCone } from "@/lib/venue/geometry";
import type { Exit, Landmark, Point, Sign, Space, WallKind } from "@/lib/venue/types";
import type { Camera } from "./camera";
import type { Ghost, Inset, Layers, PlanRun, PlanVenue, RouteView, Selection } from "./types";

const SKY = "56 189 248";
const GREEN = "52 211 153";
const ROSE = "251 113 133";
const FONT = '"Plus Jakarta Sans Variable", system-ui, sans-serif';
/** Signs can be read up to 70° from straight ahead, as in the evacuation model. */
const READING_FOV = 140;
/** Pixels between a sign and the handle that turns it. */
export const HANDLE = 46;

function coneOf(sign: Sign, walls: PlanVenue["walls"]) {
  const path = new Path2D();
  visibleCone(sign, sign.angle_deg, READING_FOV, sign.range_m, walls).forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();
  return path;
}

/** Shapes in metres that only change with the building or the run, so a frame only has to stroke them. */
export function shapesOf(venue: PlanVenue, run: PlanRun) {
  const floor = new Path2D();
  for (const s of venue.spaces) floor.rect(s.x, s.y, s.w, s.h);
  const walls = new Map<WallKind, Path2D>();
  const solids = new Map<WallKind, Path2D>();
  let corner: Path2D | undefined;
  venue.walls.forEach((w, i) => {
    const path = walls.get(w.kind) ?? new Path2D();
    path.moveTo(w.x1, w.y1);
    path.lineTo(w.x2, w.y2);
    walls.set(w.kind, path);
    // Blocks and pillars come as four sides in a row. The first two give the rectangle to fill.
    if (w.kind === "structure") return;
    const group = venue.walls.slice(0, i).filter((o) => o.kind === w.kind).length % 4;
    if (group !== 0) return;
    const side = venue.walls[i + 1];
    corner = solids.get(w.kind) ?? new Path2D();
    if (side) corner.rect(w.x1, w.y1, w.x2 - w.x1, side.y2 - side.y1);
    solids.set(w.kind, corner);
  });
  const cones = [...venue.signage.map((sign) => ({ sign, added: false })), ...run.signs.map((sign) => ({ sign, added: true }))].map(({ sign, added }) => ({ sign, added, path: coneOf(sign, venue.walls) }));
  return { floor, walls, solids, cones };
}
export type Shapes = ReturnType<typeof shapesOf>;

export type Frame = {
  venue: PlanVenue; run: PlanRun; shapes: Shapes; camera: Camera; layers: Layers; selection: Selection | null;
  size: { w: number; h: number }; dpr: number; inset: Inset; quiet: boolean;
  corridors?: readonly Corridor[] | undefined; routes?: RouteView | undefined; ghost?: Ghost | null; /** Items can be moved and turned, and every corridor shows where it can be shut. */ editing?: boolean;
};

export function drawPlan(ctx: CanvasRenderingContext2D, f: Frame) {
  const { venue, shapes, camera, layers, size, dpr, selection } = f;
  const { scale, x, y } = camera.view;
  const px = 1 / scale;
  const inPixels = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const inMetres = () => ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * x, dpr * y);

  inPixels();
  ctx.fillStyle = "#06080d";
  ctx.fillRect(0, 0, size.w, size.h);
  const centre = camera.toScreen({ x: venue.widthMeters / 2, y: venue.heightMeters / 2 });
  const glow = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, venue.widthMeters * scale * 0.75);
  glow.addColorStop(0, "rgb(30 58 95 / 0.32)");
  glow.addColorStop(1, "rgb(6 8 13 / 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size.w, size.h);
  if (layers.grid) drawGrid(ctx, camera, size);

  inMetres();
  const light = ctx.createLinearGradient(0, 0, 0, venue.heightMeters);
  light.addColorStop(0, "#1a2639");
  light.addColorStop(1, "#121b2a");
  ctx.fillStyle = light;
  ctx.fill(shapes.floor);

  // Soft shade where the floor meets a wall.
  ctx.save();
  ctx.lineCap = "round";
  ctx.clip(shapes.floor);
  for (const [width, alpha] of [[5, 0.16], [3, 0.2], [1.6, 0.26]] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgb(0 0 0 / ${alpha})`;
    for (const [kind, path] of shapes.walls) if (kind !== "pillar") ctx.stroke(path);
  }
  if (layers.graph) drawGraph(ctx, f, px);
  if (layers.signage || selection?.kind === "sign" || f.ghost?.kind === "sign") {
    const held = f.ghost?.kind === "sign" ? [{ sign: { ...f.ghost.item, x: f.ghost.place.x, y: f.ghost.place.y }, added: true }].map((c) => ({ ...c, path: coneOf(c.sign, venue.walls) })) : [];
    for (const { sign, added, path } of [...shapes.cones.filter((c) => c.sign.id !== f.ghost?.item.id), ...held]) {
      const chosen = selection?.kind === "sign" && selection.id === sign.id;
      if (!layers.signage && !chosen && sign.id !== f.ghost?.item.id) continue;
      const tone = added ? "52 211 153" : SKY;
      const strength = chosen ? 0.42 : added ? 0.3 : selection?.kind === "sign" ? 0.08 : 0.18;
      const beam = ctx.createRadialGradient(sign.x, sign.y, 0, sign.x, sign.y, sign.range_m);
      beam.addColorStop(0, `rgb(${tone} / ${strength})`);
      beam.addColorStop(1, `rgb(${tone} / ${strength * 0.12})`);
      ctx.fillStyle = beam;
      ctx.fill(path);
      if (chosen) { ctx.lineWidth = px; ctx.strokeStyle = `rgb(${tone} / 0.5)`; ctx.stroke(path); }
    }
  }
  ctx.restore();

  // Walls: a thin rim of light, then the slate body.
  ctx.lineCap = "square";
  const thickness: Record<WallKind, number> = { structure: 0.6, partition: 0.2, pillar: 0.2, counter: 0.2 };
  for (const [kind, path] of shapes.solids) {
    ctx.fillStyle = kind === "counter" ? "rgb(30 41 59 / 0.6)" : kind === "pillar" ? "#4a5f80" : "#1a2434";
    ctx.fill(path);
  }
  for (const [kind, path] of shapes.walls) {
    const body = Math.max(thickness[kind], (kind === "structure" ? 2 : 0.8) * px);
    ctx.strokeStyle = `rgb(${SKY} / ${kind === "structure" ? 0.42 : 0.3})`;
    ctx.lineWidth = body + (kind === "structure" ? 1.6 : 0.8) * px;
    ctx.stroke(path);
    if (kind === "counter") continue;
    ctx.strokeStyle = kind === "structure" ? "#364966" : "#2b3c59";
    ctx.lineWidth = body;
    ctx.stroke(path);
  }

  inPixels();
  const labels = new Labels(ctx, size, f.inset);
  if (f.routes) drawRoutes(ctx, f, f.routes, labels);
  for (const c of f.corridors ?? []) drawCorridor(ctx, f, c, labels);
  for (const e of venue.exits) drawExit(ctx, f, e, labels);
  if (layers.landmarks) for (const l of [...venue.landmarks, ...(f.run.landmarks ?? [])]) if (l.id !== f.ghost?.item.id) drawLandmark(ctx, f, l, labels);
  if (layers.signage || selection?.kind === "sign") for (const { sign, added } of shapes.cones) if (sign.id !== f.ghost?.item.id) if (layers.signage || selection?.id === sign.id) drawSign(ctx, f, sign, added, labels);
  if (f.ghost) drawGhost(ctx, f, f.ghost, labels);
  if (layers.labels && !f.quiet) {
    for (const s of venue.spaces) if (s.label) drawSpaceName(ctx, camera, s, labels);
    drawScaleBar(ctx, f);
  }
}

function drawGrid(ctx: CanvasRenderingContext2D, camera: Camera, size: { w: number; h: number }) {
  const [from, to] = [camera.toWorld({ x: 0, y: 0 }), camera.toWorld({ x: size.w, y: size.h })];
  for (const [step, alpha] of [[5, 0.028], [25, 0.05]] as const) {
    if (step * camera.view.scale < 14) continue;
    ctx.beginPath();
    for (let wx = Math.ceil(from.x / step) * step; wx <= to.x; wx += step) { const sx = Math.round(wx * camera.view.scale + camera.view.x) + 0.5; ctx.moveTo(sx, 0); ctx.lineTo(sx, size.h); }
    for (let wy = Math.ceil(from.y / step) * step; wy <= to.y; wy += step) { const sy = Math.round(wy * camera.view.scale + camera.view.y) + 0.5; ctx.moveTo(0, sy); ctx.lineTo(size.w, sy); }
    ctx.strokeStyle = `rgb(148 190 255 / ${alpha})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** The navigation graph. With results, each edge is as red as it was crowded. */
function drawGraph(ctx: CanvasRenderingContext2D, { venue, run }: Frame, px: number) {
  const nodes = new Map(venue.graph.nodes.map((n) => [n.id, n]));
  ctx.lineCap = "round";
  for (const e of venue.graph.edges) {
    const [a, b] = [nodes.get(e.a), nodes.get(e.b)];
    if (!a || !b) continue;
    const density = run.edgePeaks?.[e.id];
    const line = (width: number, color: string) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(); };
    if (density !== undefined) line(e.width_m * 0.62, densityColor(density, 0.2 + Math.min(0.35, density * 0.12)));
    line(1.4 * px, density === undefined ? "rgb(226 232 240 / 0.35)" : densityColor(density, 0.95));
  }
  for (const n of venue.graph.nodes) {
    if (n.kind === "exit") continue;
    ctx.beginPath();
    ctx.arc(n.x, n.y, 3 * px, 0, Math.PI * 2);
    ctx.fillStyle = "#06080d";
    ctx.fill();
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = "rgb(226 232 240 / 0.85)";
    ctx.stroke();
  }
}

/** Two ways between the same places. Where they share a way, the thin dashes of the shorter one run inside the band of the simpler one. */
function drawRoutes(ctx: CanvasRenderingContext2D, f: Frame, { pair, from, to }: RouteView, labels: Labels) {
  const at = (id: string) => f.venue.graph.nodes.find((n) => n.id === id);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const n of f.venue.graph.nodes) {
    const p = f.camera.toScreen(n);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#06080d";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgb(226 232 240 / 0.6)";
    ctx.stroke();
  }
  if (pair) {
    const trace = (route: Route) => { ctx.beginPath(); route.nodes.forEach((n, i) => { const p = f.camera.toScreen(n); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); };
    ctx.save();
    trace(pair.simplest);
    ctx.shadowColor = `rgb(${SKY} / 0.7)`;
    ctx.shadowBlur = 16 * f.dpr;
    ctx.lineWidth = 11;
    ctx.strokeStyle = `rgb(${SKY} / 0.55)`;
    ctx.stroke();
    ctx.restore();
    trace(pair.shortest);
    ctx.setLineDash([2, 8]);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    ctx.setLineDash([]);
    // A dot at every place where an instruction is needed.
    for (const [route, color] of [[pair.simplest, `rgb(${SKY})`], [pair.shortest, "#fff"]] as const) for (const step of route.steps) {
      if (step.action === "start" || step.action === "arrive" || step.action === "straight") continue;
      const p = f.camera.toScreen(at(step.node)!);
      ctx.beginPath();
      ctx.arc(p.x, p.y, route === pair.simplest ? 8 : 5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#06080d";
      ctx.stroke();
    }
  }
  for (const [id, name] of [[from, "From"], [to, "To"]] as const) {
    const n = at(id);
    if (!n) continue;
    const p = f.camera.toScreen(n);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = name === "From" ? "#06080d" : "#fff";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    labels.put(`${name}: ${n.label}`, { x: p.x, y: p.y - 21 }, { align: "center", keepIn: true, color: "#fff", weight: 600, force: true });
  }
}

function drawCorridor(ctx: CanvasRenderingContext2D, f: Frame, c: Corridor, labels: Labels) {
  const shut = f.run.barred?.includes(c.id) ?? false;
  const chosen = f.selection?.kind === "corridor" && f.selection.id === c.id;
  if (!shut && !chosen && !f.editing) return;
  const [a, b, mid] = [f.camera.toScreen({ x: c.x1, y: c.y1 }), f.camera.toScreen({ x: c.x2, y: c.y2 }), f.camera.toScreen(c)];
  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  if (shut) {
    ctx.shadowColor = `rgb(${ROSE} / 0.9)`;
    ctx.shadowBlur = 14 * f.dpr;
    ctx.strokeStyle = `rgb(${ROSE})`;
    ctx.lineWidth = 5;
  } else {
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = chosen ? "#fff" : "rgb(226 232 240 / 0.5)";
    ctx.lineWidth = chosen ? 2.5 : 1.5;
  }
  ctx.stroke();
  ctx.restore();
  // A knob in the middle, so that there is something to press.
  ctx.beginPath();
  ctx.arc(mid.x, mid.y, chosen ? 7 : 5, 0, Math.PI * 2);
  ctx.fillStyle = shut ? `rgb(${ROSE})` : "#0f1520";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = shut ? "#06080d" : chosen ? "#fff" : "rgb(226 232 240 / 0.8)";
  ctx.stroke();
  if (shut || chosen) labels.put(shut ? `${c.label}, closed` : c.label, { x: mid.x, y: mid.y - 17 }, { align: "center", keepIn: true, color: shut ? "#fda4af" : "#fff", weight: 600, force: true });
}

/** What is being dragged, with a ring where it has snapped, or a cross where it cannot stay. */
function drawGhost(ctx: CanvasRenderingContext2D, f: Frame, ghost: Ghost, labels: Labels) {
  const { place } = ghost;
  const at = f.camera.toScreen(place);
  if (place.node) {
    ctx.beginPath();
    ctx.arc(at.x, at.y, 23, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(${GREEN})`;
    ctx.stroke();
  }
  ctx.save();
  if (!place.ok) ctx.globalAlpha = 0.45;
  const moved = { x: place.x, y: place.y };
  if (ghost.kind === "sign") drawSign(ctx, { ...f, selection: { kind: "sign", id: ghost.item.id } }, { ...ghost.item, ...moved }, true, labels);
  else drawLandmark(ctx, { ...f, selection: { kind: "landmark", id: ghost.item.id } }, { ...ghost.item, ...moved }, labels);
  ctx.restore();
  if (!place.ok) {
    ctx.beginPath();
    ctx.moveTo(at.x - 9, at.y - 9); ctx.lineTo(at.x + 9, at.y + 9); ctx.moveTo(at.x + 9, at.y - 9); ctx.lineTo(at.x - 9, at.y + 9);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.strokeStyle = `rgb(${ROSE})`;
    ctx.stroke();
  }
  labels.put(ghost.note ? ghost.note : place.node ? `At ${place.node.label}` : place.ok ? "Free position" : "Nobody can stand here", { x: at.x, y: at.y + 38 }, { align: "center", color: place.ok ? "#a7f3d0" : "#fda4af", weight: 500, force: true });
}

function drawExit(ctx: CanvasRenderingContext2D, f: Frame, e: Exit, labels: Labels) {
  const closed = e.is_blocked || f.run.blocked.includes(e.id);
  const chosen = f.selection?.kind === "exit" && f.selection.id === e.id;
  const at = f.camera.toScreen(e);
  const half = (e.width / 2) * f.camera.view.scale;
  const tone = closed ? "251 113 133" : "52 211 153";
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(rad(e.outward_deg));
  // Light that falls out of an open door. A closed one is a bar.
  const reach = closed ? 0 : Math.max(16, 7 * f.camera.view.scale);
  if (!closed) {
    const spill = ctx.createLinearGradient(0, 0, reach, 0);
    spill.addColorStop(0, `rgb(${tone} / ${chosen ? 0.75 : 0.5})`);
    spill.addColorStop(1, `rgb(${tone} / 0)`);
    ctx.fillStyle = spill;
    ctx.beginPath();
    ctx.moveTo(0, -half);
    ctx.lineTo(reach, -half * 1.35);
    ctx.lineTo(reach, half * 1.35);
    ctx.lineTo(0, half);
    ctx.fill();
  }
  ctx.shadowColor = `rgb(${tone} / 0.9)`;
  ctx.shadowBlur = (closed ? 14 : 8) * f.dpr;
  ctx.strokeStyle = `rgb(${tone})`;
  ctx.lineWidth = closed ? 5 : chosen ? 4 : 2.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -half);
  ctx.lineTo(0, half);
  ctx.stroke();
  ctx.restore();
  if (f.quiet && !closed) return;
  const gap = Math.max(reach * 0.55, 12) + 7;
  const a = rad(e.outward_deg);
  // Doors in the east and west have their name below them, where no panel covers it.
  const sideways = Math.abs(Math.cos(a)) > 0.5;
  labels.put(closed ? `${e.label}, closed` : e.label, { x: at.x, y: sideways ? at.y + half + 15 : at.y + Math.sin(a) * gap }, { align: "center", keepIn: true, color: closed ? "#fda4af" : "#a7f3d0", weight: 600, force: chosen || closed });
}

function drawLandmark(ctx: CanvasRenderingContext2D, f: Frame, l: Landmark, labels: Labels) {
  const at = f.camera.toScreen(l);
  const chosen = f.selection?.kind === "landmark" && f.selection.id === l.id;
  // The halo is as large as the landmark is conspicuous.
  const halo = (9 + 20 * l.visual_salience) * (chosen ? 1.25 : 1);
  const aura = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, halo);
  aura.addColorStop(0, `rgb(253 230 190 / ${chosen ? 0.55 : 0.34})`);
  aura.addColorStop(1, "rgb(253 230 190 / 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(at.x, at.y, halo, 0, Math.PI * 2);
  ctx.fill();
  const r = chosen ? 6.5 : 5;
  ctx.beginPath();
  ctx.moveTo(at.x, at.y - r);
  ctx.lineTo(at.x + r, at.y);
  ctx.lineTo(at.x, at.y + r);
  ctx.lineTo(at.x - r, at.y);
  ctx.closePath();
  ctx.fillStyle = "#fdebd0";
  ctx.fill();
  if (!f.quiet) labels.put(l.name, { x: at.x, y: at.y + 17 }, { align: "center", color: "#f3e3c8", weight: 500, force: chosen });
}

function drawSign(ctx: CanvasRenderingContext2D, f: Frame, s: Sign, added: boolean, labels: Labels) {
  const at = f.camera.toScreen(s);
  const chosen = f.selection?.kind === "sign" && f.selection.id === s.id;
  const target = f.venue.exits.find((e) => e.id === s.target_exit_id);
  const size = Math.min(26, Math.max(13, f.camera.view.scale * 2.1)) * (chosen ? 1.2 : 1);
  if (added && chosen && f.editing) {
    // The handle that turns the sign lies where its face looks.
    const a = rad(s.angle_deg);
    const knob = { x: at.x + Math.cos(a) * HANDLE, y: at.y + Math.sin(a) * HANDLE };
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(knob.x, knob.y);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgb(255 255 255 / 0.7)";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(knob.x, knob.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgb(${GREEN})`;
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.shadowColor = added ? "rgb(52 211 153 / 0.9)" : "rgb(45 90 220 / 0.9)";
  ctx.shadowBlur = (added || chosen ? 14 : 6) * f.dpr;
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.24);
  ctx.fillStyle = added ? "#059669" : "#2347b8";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = chosen ? 2 : 1;
  ctx.strokeStyle = chosen ? "#fff" : "rgb(255 255 255 / 0.55)";
  ctx.stroke();
  // The arrow shows the way, as the crow flies, to the exit the sign names.
  if (target) ctx.rotate(Math.atan2(target.y - s.y, target.x - s.x));
  ctx.beginPath();
  ctx.moveTo(-size * 0.26, 0);
  ctx.lineTo(size * 0.24, 0);
  ctx.moveTo(size * 0.02, -size * 0.22);
  ctx.lineTo(size * 0.25, 0);
  ctx.lineTo(size * 0.02, size * 0.22);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = Math.max(1.4, size * 0.1);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
  if (!f.quiet && (chosen || added || f.camera.view.scale > 8.5)) labels.put(`${added ? "New: " : ""}${s.label}`, { x: at.x, y: at.y - size / 2 - 9 }, { align: "center", color: added ? "#a7f3d0" : "#bfdbfe", weight: 600, force: chosen });
}

function drawSpaceName(ctx: CanvasRenderingContext2D, camera: Camera, s: Space, labels: Labels) {
  const [w, h] = [s.w * camera.view.scale, s.h * camera.view.scale];
  const upright = h > w * 1.6;
  if (Math.max(w, h) < 70 || Math.min(w, h) < 22) return;
  const at = upright ? camera.toScreen({ x: s.x + s.w / 2, y: s.y + s.h / 2 }) : camera.toScreen({ x: s.x, y: s.y });
  if (upright) {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `500 11px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (ctx.measureText(s.label).width < h - 12) { ctx.fillStyle = "rgb(178 196 222 / 0.62)"; ctx.fillText(s.label, 0, 0); }
    ctx.restore();
    return;
  }
  labels.put(s.label, { x: at.x + 11, y: at.y + 16 }, { align: "left", color: "rgb(178 196 222 / 0.75)", weight: 500, width: w - 16 });
}

function drawScaleBar(ctx: CanvasRenderingContext2D, f: Frame) {
  const metres = [5, 10, 20, 50].find((m) => m * f.camera.view.scale >= 60) ?? 50;
  const length = metres * f.camera.view.scale;
  const [x, y] = [f.size.w - f.inset.right - length - 14, f.size.h - f.inset.bottom + 4];
  ctx.strokeStyle = ctx.fillStyle = "rgb(178 196 222 / 0.8)";
  ctx.lineWidth = 1.5;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(x, y - 5); ctx.lineTo(x, y); ctx.lineTo(x + length, y); ctx.lineTo(x + length, y - 5);
  ctx.stroke();
  ctx.font = `500 11px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`${metres} m`, x + length / 2, y - 6);
}

type LabelStyle = { align: "left" | "center" | "right"; color: string; weight: number; force?: boolean; width?: number; keepIn?: boolean };
/** Puts names on the plan in order of importance, and leaves out those that would cover another. */
class Labels {
  private taken: { l: number; t: number; r: number; b: number }[] = [];
  constructor(private ctx: CanvasRenderingContext2D, private size: { w: number; h: number }, private inset: Inset) {}
  put(text: string, at: Point, { align, color, weight, force, width, keepIn }: LabelStyle) {
    const { ctx } = this;
    ctx.font = `${weight} 12px ${FONT}`;
    const w = ctx.measureText(text).width;
    if (width !== undefined && w > width) return;
    let l = align === "left" ? at.x : align === "right" ? at.x - w : at.x - w / 2;
    // Only what is on the plan's part of the screen is moved. The rest has been panned away on purpose.
    const [low, high] = [Math.max(6, this.inset.left - 12), this.size.w - Math.max(6, this.inset.right - 12)];
    if ((force || keepIn) && at.x > low && at.x < high) l = Math.min(high - w, Math.max(low, l));
    const box = { l: l - 3, t: at.y - 8, r: l + w + 3, b: at.y + 8 };
    if (!force && this.taken.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t)) return;
    this.taken.push(box);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgb(6 8 13 / 0.75)";
    ctx.strokeText(text, l, at.y);
    ctx.fillStyle = color;
    ctx.fillText(text, l, at.y);
  }
}
