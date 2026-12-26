"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Point } from "@/lib/venue/types";
import { SIM } from "@/lib/sim/constants";
import { Camera } from "./camera";
import { drawPlan, shapesOf } from "./draw";
import { createPainter, drawLive, paintHeat } from "./draw-live";
import type { Inset, Layers, Live, PlanRun, PlanVenue, Selection } from "./types";

type Props = {
  venue: PlanVenue; run: PlanRun; layers: Layers; inset: Inset; label: string;
  selection?: Selection | null; onSelect?: (selection: Selection | null) => void;
  /** A picture instead of an instrument: no input, no names. */
  quiet?: boolean;
  live?: Live;
};
const TOUCH = 24;
/** Milliseconds of a frame that the physics may use. A slow device falls behind real time instead of freezing. */
const BUDGET = 11;

/** The plan on one canvas and the people on another above it. Neither goes through React's render cycle, and both rest when nothing moves. */
export default function Floorplan({ venue, run, layers, inset, label, selection = null, onSelect, quiet = false, live }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const crowd = useRef<HTMLCanvasElement>(null);
  const camera = useRef(new Camera());
  const shapes = useMemo(() => shapesOf(venue, run), [venue, run]);
  const latest = useRef({ venue, run, layers, inset, selection, shapes, quiet, live });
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
      if (moving || stale.current) drawPlan(ctx, { ...state, camera: camera.current, size, dpr });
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
    latest.current = { venue, run, layers, inset, selection, shapes, quiet, live };
    // Following starts near enough to make out single people.
    if (live && live.follow !== null && before.live?.follow !== live.follow && live.simulation.present[live.follow]) { touched.current = true; camera.current.focus({ x: live.simulation.x[live.follow]!, y: live.simulation.y[live.follow]! }, screen.current, inset); }
    if (live?.follow === null && typeof before.live?.follow === "number") { touched.current = false; fit(false); }
    if (before.venue !== venue) { touched.current = false; fit(true); }
    else if (selection && (selection.id !== before.selection?.id || selection.kind !== before.selection?.kind)) {
      const list = selection.kind === "exit" ? venue.exits : selection.kind === "landmark" ? venue.landmarks : [...venue.signage, ...run.signs];
      const item = list.find((i) => i.id === selection.id);
      if (item) {
        const at = camera.current.toScreen(item);
        const { w, h } = screen.current;
        const hidden = at.x < inset.left + 30 || at.x > w - inset.right - 30 || at.y < inset.top + 10 || at.y > h - inset.bottom - 10;
        if (hidden) { touched.current = true; camera.current.focus(item, screen.current, inset); }
      }
    } else if (!touched.current && before.inset !== inset) fit(false);
    wake.current();
  }, [venue, run, layers, inset, selection, shapes, quiet, live]);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({ moved: 0, vx: 0, vy: 0, at: 0 });
  const place = (event: PointerEvent): Point => { const box = canvas.current!.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };

  const onDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, place(event));
    if (pointers.current.size === 1) gesture.current = { moved: 0, vx: 0, vy: 0, at: event.timeStamp };
  };
  const onMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const was = pointers.current.get(event.pointerId);
    if (!was) return;
    const now = place(event);
    const [dx, dy] = [now.x - was.x, now.y - was.y];
    const g = gesture.current;
    g.moved += Math.hypot(dx, dy);
    if (pointers.current.size === 1) {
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
      const person = nearestPerson(at);
      if (person !== null) live!.onFollow?.(person);
      else onSelect?.(hit(at));
    }
    else if (event.timeStamp - g.at < 60) { camera.current.release(g.vx, g.vy); wake.current(); }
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
    const items = [
      ...(layers.signage ? [...venue.signage, ...run.signs].map((i) => ({ kind: "sign" as const, i })) : []),
      ...(layers.landmarks ? venue.landmarks.map((i) => ({ kind: "landmark" as const, i })) : []),
      ...venue.exits.map((i) => ({ kind: "exit" as const, i })),
    ].map(({ kind, i }) => { const s = camera.current.toScreen(i); return { kind, id: i.id, d: Math.hypot(s.x - at.x, s.y - at.y) }; });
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
    else if (event.key === "Escape") { live?.onFollow?.(null); onSelect?.(null); }
    else return;
    event.preventDefault();
    wake.current();
  };

  const above = <canvas ref={crowd} aria-hidden className="pointer-events-none absolute inset-0 size-full" />;
  if (quiet) return <><canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full" />{above}</>;
  return (
    <><canvas ref={canvas} role="application" tabIndex={0} aria-label={`${label}. Arrow keys move, plus and minus zoom, zero shows the whole plan.`}
      className="absolute inset-0 size-full cursor-grab touch-none -outline-offset-2 active:cursor-grabbing"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} />{above}</>
  );
}
