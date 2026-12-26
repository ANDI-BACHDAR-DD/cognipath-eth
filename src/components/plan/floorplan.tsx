"use client";

import { useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Point } from "@/lib/venue/types";
import { Camera } from "./camera";
import { drawPlan, shapesOf } from "./draw";
import type { Inset, Layers, PlanRun, PlanVenue, Selection } from "./types";

type Props = {
  venue: PlanVenue; run: PlanRun; layers: Layers; inset: Inset; label: string;
  selection?: Selection | null; onSelect?: (selection: Selection | null) => void;
  /** A picture instead of an instrument: no input, no names. */
  quiet?: boolean;
};
const TOUCH = 24;

/** The plan on a canvas. It draws only when something changed, and never through React's render cycle. */
export default function Floorplan({ venue, run, layers, inset, label, selection = null, onSelect, quiet = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const camera = useRef(new Camera());
  const shapes = useMemo(() => shapesOf(venue, run), [venue, run]);
  const latest = useRef({ venue, run, layers, inset, selection, shapes, quiet });
  const wake = useRef<() => void>(() => {});
  const touched = useRef(false);
  const screen = useRef({ w: 0, h: 0 });
  const fit = (jump: boolean) => camera.current.fit({ w: latest.current.venue.widthMeters, h: latest.current.venue.heightMeters }, screen.current, latest.current.inset, jump);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d", { alpha: false })!;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let before = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, before ? (now - before) / 1000 : 0.016);
      const moving = camera.current.step(dt, calm.matches);
      drawPlan(ctx, { ...latest.current, camera: camera.current, size: screen.current, dpr: el.width / screen.current.w });
      before = moving ? now : 0;
      frame = moving ? requestAnimationFrame(draw) : 0;
    };
    wake.current = () => { if (!frame && screen.current.w) frame = requestAnimationFrame(draw); };
    const observer = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      screen.current = { w: width, h: height };
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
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
    latest.current = { venue, run, layers, inset, selection, shapes, quiet };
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
  }, [venue, run, layers, inset, selection, shapes, quiet]);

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
    if (g.moved <= 4) { if (event.type === "pointerup") onSelect?.(hit(at)); }
    else if (event.timeStamp - g.at < 60) { camera.current.release(g.vx, g.vy); wake.current(); }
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
    else if (event.key === "Escape") onSelect?.(null);
    else return;
    event.preventDefault();
    wake.current();
  };

  if (quiet) return <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full" />;
  return (
    <canvas ref={canvas} role="application" tabIndex={0} aria-label={`${label}. Arrow keys move, plus and minus zoom, zero shows the whole plan.`}
      className="absolute inset-0 size-full cursor-grab touch-none -outline-offset-2 active:cursor-grabbing"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} />
  );
}
