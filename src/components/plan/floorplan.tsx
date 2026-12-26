"use client";

import { useEffect, useImperativeHandle, useMemo, useRef, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import type { Corridor } from "@/lib/closures";
import { bearing } from "@/lib/venue/geometry";
import type { Point } from "@/lib/venue/types";
import { SIM } from "@/lib/sim/constants";
import { cn } from "@/lib/utils";
import { Camera } from "./camera";
import { drawPlan, HANDLE, shapesOf } from "./draw";
import { createPainter, drawLive, paintHeat } from "./draw-live";
import type { Editing, Ghost, Inset, Item, Layers, Live, PlanHandle, PlanRun, PlanVenue, RouteView, Selection } from "./types";

type Props = {
  venue: PlanVenue; run: PlanRun; layers: Layers; inset: Inset; label: string;
  selection?: Selection | null; onSelect?: (selection: Selection | null) => void;
  /** A picture instead of an instrument: no input, no names. */
  quiet?: boolean;
  live?: Live;
  corridors?: readonly Corridor[]; routes?: RouteView | undefined; editing?: Editing | undefined; handle?: Ref<PlanHandle>;
};
const TOUCH = 24;
/** Milliseconds of a frame that the physics may use. A slow device falls behind real time instead of freezing. */
const BUDGET = 11;

type Hold = Item & { how: "move" | "turn" };
const itemsOf = (venue: PlanVenue, run: PlanRun, corridors: readonly Corridor[] = []) => ({ exit: venue.exits, corridor: corridors, sign: [...venue.signage, ...run.signs], landmark: [...venue.landmarks, ...(run.landmarks ?? [])] });

/** The plan on one canvas and the people on another above it. Neither goes through React's render cycle, and both rest when nothing moves. */
export default function Floorplan({ venue, run, layers, inset, label, selection = null, onSelect, quiet = false, live, corridors, routes, editing, handle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const crowd = useRef<HTMLCanvasElement>(null);
  const camera = useRef(new Camera());
  const shapes = useMemo(() => shapesOf(venue, run), [venue, run]);
  const latest = useRef({ venue, run, layers, inset, selection, shapes, quiet, live, corridors, routes, editing });
  const ghost = useRef<Ghost | null>(null);
  const shut = useRef<{ simulation: unknown; run: unknown }>({ simulation: null, run: null });
  const stale = useRef(true);
  const wake = useRef<() => void>(() => {});
  const touched = useRef(false);
  const screen = useRef({ w: 0, h: 0 });
  const fit = (jump: boolean) => camera.current.fit({ w: latest.current.venue.widthMeters, h: latest.current.venue.heightMeters }, screen.current, latest.current.inset, jump);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d", { alpha: false })!;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const over = crowd.current!;
    const people = over.getContext("2d")!;
    const painter = createPainter();
    let frame = 0;
    let before = 0;
    let owed = 0;
    let reported = 0;
    let heated: { of: unknown; time: number } = { of: null, time: -1 };
    const draw = (now: number) => {
      const dt = Math.min(0.05, before ? (now - before) / 1000 : 0.016);
      const state = latest.current;
      const sim = state.live?.simulation;
      const playing = !!sim && state.live!.playing && !sim.done;
      if (sim && playing) {
        // Physics runs at its own fixed step, however fast the screen is.
        owed = Math.min(owed + dt * state.live!.speed, 0.25);
        const start = performance.now();
        while (owed >= SIM.step && !sim.done && performance.now() - start < BUDGET) { sim.step(); owed -= SIM.step; }
      }
      const follow = state.live?.follow ?? null;
      if (sim && follow !== null && sim.present[follow]) camera.current.track({ x: sim.x[follow]!, y: sim.y[follow]! }, screen.current, state.inset);
      const moving = camera.current.step(dt, calm.matches);
      const size = screen.current;
      const dpr = el.width / size.w;
      if (moving || stale.current) drawPlan(ctx, { ...state, editing: !!state.editing, ghost: ghost.current, camera: camera.current, size, dpr });
      if (sim) {
        if (state.layers.heat && (heated.of !== sim || sim.time - heated.time > 0.24)) { paintHeat(painter, sim); heated = { of: sim, time: sim.time }; }
        drawLive(people, { simulation: sim, painter, camera: camera.current, layers: state.layers, shapes: state.shapes, walls: state.venue.walls, size, dpr, follow, now });
        if (state.live!.onReport && (now - reported > 100 || stale.current || sim.done)) {
          reported = now;
          state.live!.onReport({ telemetry: sim.telemetry(), portrait: follow === null ? null : sim.portrait(follow), series: sim.series.slice(), leftBy: { ...sim.leftBy }, readers: [...sim.readers] });
        }
        if (playing && sim.done) state.live!.onDone?.();
      } else people.clearRect(0, 0, over.width, over.height);
      stale.current = false;
      const again = moving || playing;
      before = again ? now : 0;
      frame = again ? requestAnimationFrame(draw) : 0;
    };
    wake.current = () => { stale.current = true; if (!frame && screen.current.w) frame = requestAnimationFrame(draw); };
    const observer = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      screen.current = { w: width, h: height };
      el.width = over.width = Math.round(width * dpr);
      el.height = over.height = Math.round(height * dpr);
      if (!touched.current) fit(true);
      wake.current();
    });
    observer.observe(el);
    // The names are drawn with the page's font, which may arrive after the first frame.
    document.fonts.ready.then(() => wake.current());
    const onWheel = (event: globalThis.WheelEvent) => {
      if (latest.current.quiet) return;
      event.preventDefault();
      touched.current = true;
      const box = el.getBoundingClientRect();
      camera.current.zoom(Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * (event.ctrlKey ? 0.012 : 0.0035)), { x: event.clientX - box.left, y: event.clientY - box.top });
      wake.current();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { observer.disconnect(); cancelAnimationFrame(frame); el.removeEventListener("wheel", onWheel); };
  }, []);

  useEffect(() => {
    const before = latest.current;
    latest.current = { venue, run, layers, inset, selection, shapes, quiet, live, corridors, routes, editing };
    // Doors open and close in a running simulation. Nobody has to start again.
    if (live && (shut.current.simulation !== live.simulation || shut.current.run !== run)) { live.simulation.close(run.blocked, run.barred ?? []); shut.current = { simulation: live.simulation, run }; }
    // Following starts near enough to make out single people.
    if (live && live.follow !== null && before.live?.follow !== live.follow && live.simulation.present[live.follow]) { touched.current = true; camera.current.focus({ x: live.simulation.x[live.follow]!, y: live.simulation.y[live.follow]! }, screen.current, inset); }
    if (live?.follow === null && typeof before.live?.follow === "number") { touched.current = false; fit(false); }
    if (before.venue !== venue) { touched.current = false; fit(true); }
    else if (selection && (selection.id !== before.selection?.id || selection.kind !== before.selection?.kind)) {
      const item = itemsOf(venue, run, corridors)[selection.kind].find((i) => i.id === selection.id);
      if (item) {
        const at = camera.current.toScreen(item);
        const { w, h } = screen.current;
        const hidden = at.x < inset.left + 30 || at.x > w - inset.right - 30 || at.y < inset.top + 10 || at.y > h - inset.bottom - 10;
        if (hidden) { touched.current = true; camera.current.focus(item, screen.current, inset); }
      }
    } else if (!touched.current && before.inset !== inset) fit(false);
    wake.current();
  }, [venue, run, layers, inset, selection, shapes, quiet, live, corridors, routes, editing]);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ moved: number; vx: number; vy: number; at: number; hold: Hold | null }>({ moved: 0, vx: 0, vy: 0, at: 0, hold: null });
  const place = (event: PointerEvent): Point => { const box = canvas.current!.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };

  const onDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, place(event));
    if (pointers.current.size === 1) gesture.current = { moved: 0, vx: 0, vy: 0, at: event.timeStamp, hold: grab(place(event)) };
    else { gesture.current.hold = null; ghost.current = null; }
  };
  /** What a press at this place takes hold of: the handle of the chosen sign, or something that was added. */
  const grab = (at: Point): Hold | null => {
    if (!editing) return null;
    const chosen = selection?.kind === "sign" ? run.signs.find((s) => s.id === selection.id) : undefined;
    if (chosen) {
      const s = camera.current.toScreen(chosen);
      const a = (chosen.angle_deg * Math.PI) / 180;
      if (Math.hypot(s.x + Math.cos(a) * HANDLE - at.x, s.y + Math.sin(a) * HANDLE - at.y) < 18) return { how: "turn", kind: "sign", item: chosen };
    }
    const found = hit(at);
    const sign = found?.kind === "sign" && run.signs.find((s) => s.id === found.id);
    if (sign) return { how: "move", kind: "sign", item: sign };
    const landmark = found?.kind === "landmark" && run.landmarks?.find((l) => l.id === found.id);
    return landmark ? { how: "move", kind: "landmark", item: landmark } : null;
  };
  const hold = (h: Hold, at: Point, fine: boolean) => {
    const p = camera.current.toWorld(at);
    if (h.how === "move") ghost.current = { ...h, place: editing!.place(p) };
    else if (h.kind === "sign") {
      const step = fine ? 5 : 15;
      const angle = (Math.round(bearing(h.item, p) / step) * step + 360) % 360;
      ghost.current = { kind: "sign", item: { ...h.item, angle_deg: angle }, place: { x: h.item.x, y: h.item.y, node: null, ok: true }, note: `Faces ${angle}°` };
    }
  };
  const onMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const was = pointers.current.get(event.pointerId);
    if (!was) {
      if (event.pointerType === "mouse") { const over = place(event); event.currentTarget.style.cursor = grab(over)?.how === "turn" || hit(over) || (routes && nearestNode(over)) ? "pointer" : ""; }
      return;
    }
    const now = place(event);
    const [dx, dy] = [now.x - was.x, now.y - was.y];
    const g = gesture.current;
    g.moved += Math.hypot(dx, dy);
    if (g.hold) { if (g.moved > 4) hold(g.hold, now, event.shiftKey); }
    else if (pointers.current.size === 1) {
      if (g.moved > 4) {
        touched.current = true;
        camera.current.drag(dx, dy);
        const dt = Math.max(1, event.timeStamp - g.at) / 1000;
        g.vx = g.vx * 0.6 + (dx / dt) * 0.4;
        g.vy = g.vy * 0.6 + (dy / dt) * 0.4;
      }
    } else {
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)![1];
      const spread = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
      touched.current = true;
      camera.current.drag(dx / 2, dy / 2);
      camera.current.zoom(spread(now) / spread(was), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }, true);
    }
    g.at = event.timeStamp;
    pointers.current.set(event.pointerId, now);
    wake.current();
  };
  const onUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const at = pointers.current.get(event.pointerId);
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (!at || pointers.current.size) return;
    if (g.moved <= 4) {
      if (event.type !== "pointerup") return;
      if (routes) { const node = nearestNode(at); if (node) routes.onPick(node); return; }
      if (g.hold) { onSelect?.({ kind: g.hold.kind, id: g.hold.item.id }); return; }
      // While the plan is being changed, its parts come before the people who stand on them.
      const part = editing ? hit(at) : null;
      const person = part ? null : nearestPerson(at);
      if (person !== null) live!.onFollow?.(person);
      else onSelect?.(part ?? hit(at));
    }
    else if (g.hold) {
      const held = ghost.current;
      ghost.current = null;
      if (held && event.type === "pointerup") {
        if (g.hold.how === "turn" && held.kind === "sign") editing!.onTurn(held.item.id, held.item.angle_deg);
        else if (held.place.ok) editing!.onMove(held.item.id, held.place);
      }
      wake.current();
    }
    else if (event.timeStamp - g.at < 60) { camera.current.release(g.vx, g.vy); wake.current(); }
  };
  const nearestNode = (at: Point): string | null => {
    const near = venue.graph.nodes.map((n) => { const s = camera.current.toScreen(n); return { id: n.id, d: Math.hypot(s.x - at.x, s.y - at.y) }; }).sort((a, b) => a.d - b.d)[0];
    return near && near.d < TOUCH ? near.id : null;
  };
  const nearestPerson = (at: Point): number | null => {
    if (!live?.onFollow || !layers.agents) return null;
    const { simulation: sim } = live;
    const p = camera.current.toWorld(at);
    let [best, near] = [-1, Math.max(0.5, 11 / camera.current.view.scale)];
    for (let i = 0; i < sim.count; i++) { const d = sim.present[i] ? Math.hypot(sim.x[i]! - p.x, sim.y[i]! - p.y) : Infinity; if (d < near) [best, near] = [i, d]; }
    return best < 0 ? null : best;
  };
  const hit = (at: Point): Selection | null => {
    const all = itemsOf(venue, run, corridors);
    const shown = (kind: Selection["kind"], id: string) => (kind === "sign" ? layers.signage : kind === "landmark" ? layers.landmarks : kind === "corridor" ? !!editing || !!run.barred?.includes(id) : true);
    const items = (["sign", "landmark", "corridor", "exit"] as const).flatMap((kind) => all[kind].filter((i) => shown(kind, i.id)).map((i) => { const s = camera.current.toScreen(i); return { kind, id: i.id, d: Math.hypot(s.x - at.x, s.y - at.y) }; }));
    const best = items.sort((a, b) => a.d - b.d)[0];
    return best && best.d < TOUCH ? { kind: best.kind, id: best.id } : null;
  };
  const onKey = (event: KeyboardEvent) => {
    const { w, h } = screen.current;
    const pan: Record<string, [number, number]> = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] };
    const move = pan[event.key];
    if (move) { touched.current = true; camera.current.pan(...move); }
    else if (event.key === "+" || event.key === "=") { touched.current = true; camera.current.zoom(1.3, { x: w / 2, y: h / 2 }); }
    else if (event.key === "-") { touched.current = true; camera.current.zoom(1 / 1.3, { x: w / 2, y: h / 2 }); }
    else if (event.key === "0") { touched.current = false; fit(false); }
    else if ((event.key === "Delete" || event.key === "Backspace") && editing && selection && [...run.signs, ...(run.landmarks ?? [])].some((i) => i.id === selection.id)) editing.onRemove(selection.id);
    else if (event.key === "Escape") { live?.onFollow?.(null); onSelect?.(null); }
    else return;
    event.preventDefault();
    wake.current();
  };

  useImperativeHandle(handle, (): PlanHandle => ({
    drag(item: Item, clientX, clientY) {
      const el = canvas.current!;
      const box = el.getBoundingClientRect();
      const { place: settle, aim } = latest.current.editing!;
      const spot = settle(camera.current.toWorld({ x: clientX - box.left, y: clientY - box.top }));
      // Over a panel there is no plan to put it on.
      ghost.current = document.elementFromPoint(clientX, clientY) === el ? { ...aim(item, spot), place: spot } : null;
      wake.current();
    },
    drop() {
      const at = ghost.current?.place;
      ghost.current = null;
      wake.current();
      return at?.ok ? at : null;
    },
    middle() {
      const { w, h } = screen.current;
      const { inset: i } = latest.current;
      return camera.current.toWorld({ x: (w + i.left - i.right) / 2, y: (h + i.top - i.bottom) / 2 });
    },
  }), []);

  const above = <canvas ref={crowd} aria-hidden className={cn("pointer-events-none absolute inset-0 size-full transition-opacity duration-300", routes ? "opacity-30" : editing && "opacity-65")} />;
  if (quiet) return <><canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full" />{above}</>;
  return (
    <><canvas ref={canvas} role="application" tabIndex={0} aria-label={`${label}. Arrow keys move, plus and minus zoom, zero shows the whole plan.`}
      className="absolute inset-0 size-full cursor-grab touch-none -outline-offset-2 active:cursor-grabbing"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} />{above}</>
  );
}
