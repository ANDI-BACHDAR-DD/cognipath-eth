"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DensityPoint } from "@/lib/benchmark/types";
import { densityColor } from "@/lib/los";
import { cn, formatNumber } from "@/lib/utils";

const [W, H] = [320, 62];
const allOut = (series: readonly DensityPoint[]) => series.find((p) => p.evacuated_pct >= 99.9)?.t ?? series.at(-1)?.t ?? 0;

/** How many are out over time, against the graph model. Bars below show how dense the fullest place was. */
export function Timeline({ live, graph, className }: { live: readonly DensityPoint[]; graph: readonly DensityPoint[] | null; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const end = Math.max(60, allOut(live), graph ? allOut(graph) : 0);
  const x = (t: number) => (t / end) * W;
  const y = (p: DensityPoint) => 3 + (H - 20) * (1 - p.evacuated_pct / 100);
  const path = (series: readonly DensityPoint[]) => series.filter((p) => p.t <= end).map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p).toFixed(1)}`).join("");
  const near = (series: readonly DensityPoint[]) => (at === null ? undefined : series[Math.min(series.length - 1, Math.round(at / 5))]);
  const [mine, theirs] = [near(live), graph ? near(graph) : undefined];
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.round((Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * end) / 5) * 5);
  };
  const onKey = (event: KeyboardEvent) => {
    const by = event.key === "ArrowRight" ? 5 : event.key === "ArrowLeft" ? -5 : 0;
    if (!by) return;
    event.preventDefault();
    setAt((t) => Math.max(0, Math.min(end, (t ?? 0) + by)));
  };
  const text = at === null ? null : `${at} s: ${at <= (live.at(-1)?.t ?? 0) && mine ? `${formatNumber(mine.evacuated_pct)}% out` : "not yet"}${theirs ? `, graph ${formatNumber(theirs.evacuated_pct)}%` : ""}`;
  const last = live.at(-1);
  return (
    <figure className={cn("w-full lg:w-72", className)}>
      <figcaption className="flex justify-between gap-3 text-[0.8125rem] whitespace-nowrap text-muted">
        {text ? <span className="num text-ink">{text}</span> : <><span>People out over time</span>{graph && <span className="flex items-center gap-1.5"><svg width="16" height="2" aria-hidden><path d="M0 1h16" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" /></svg>graph model</span>}</>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="slider" tabIndex={0} aria-label="Time after the alarm" aria-valuemin={0} aria-valuemax={end} aria-valuenow={at ?? 0} aria-valuetext={text ?? "Use the arrow keys to read values"}
        className="mt-1.5 block h-16 w-full touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={onKey} onBlur={() => setAt(null)}>
        <defs><linearGradient id="out" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-flow)" stopOpacity="0.32" /><stop offset="1" stopColor="var(--color-flow)" stopOpacity="0" /></linearGradient></defs>
        <path d={`M0 ${H - 16.5}H${W}`} stroke="white" strokeOpacity="0.1" vectorEffect="non-scaling-stroke" />
        {live.filter((p) => p.t <= end).map((p) => { const h = Math.min(12, (p.peak / 4) * 12); return <rect key={p.t} x={x(p.t)} y={H - h} width={Math.max(1, x(5) - 1)} height={h} fill={densityColor(p.peak)} opacity="0.85" />; })}
        {graph && <path d={path(graph)} fill="none" stroke="var(--color-muted)" strokeWidth="1.3" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        {last && live.length > 1 && <><path d={`${path(live)}L${x(Math.min(end, last.t)).toFixed(1)} ${H - 17}L0 ${H - 17}Z`} fill="url(#out)" /><path d={path(live)} fill="none" stroke="var(--color-flow)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></>}
        {at !== null && <path d={`M${x(at)} 0V${H}`} stroke="white" strokeOpacity="0.7" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="num mt-1 flex justify-between text-[0.6875rem] text-muted" aria-hidden><span>0 s</span><span>{end} s</span></div>
    </figure>
  );
}
