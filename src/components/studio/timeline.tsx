"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DensityPoint, MetricsSummary } from "@/lib/benchmark/types";
import { densityColor } from "@/lib/los";
import { cn, formatNumber } from "@/lib/utils";

const [W, H] = [320, 62];
const path = (series: readonly DensityPoint[], end: number, y: (p: DensityPoint) => number) => series.map((p, i) => `${i ? "L" : "M"}${((p.t / end) * W).toFixed(1)} ${y(p).toFixed(1)}`).join("");

/** How many are out over time, against the baseline. Bars below show how dense the fullest place was. */
export function Timeline({ metrics, base, className }: { metrics: MetricsSummary; base: MetricsSummary | null; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const series = metrics.density_timeseries;
  const last = (m: MetricsSummary) => m.density_timeseries.find((p) => p.evacuated_pct >= 99.9)?.t ?? m.density_timeseries.at(-1)!.t;
  const end = Math.max(last(metrics), base ? last(base) : 0);
  const step = series[1] ? series[1].t - series[0]!.t : 5;
  const shown = series.filter((p) => p.t <= end);
  const point = at === null ? null : (shown[Math.min(shown.length - 1, Math.round(at / step))] ?? null);
  const y = (p: DensityPoint) => 3 + (H - 20) * (1 - p.evacuated_pct / 100);
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * end);
  };
  const onKey = (event: KeyboardEvent) => {
    const by = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    if (!by) return;
    event.preventDefault();
    setAt((t) => Math.max(0, Math.min(end, (t ?? 0) + by)));
  };
  const text = point ? `${point.t} s: ${formatNumber(point.evacuated_pct)}% out, densest ${formatNumber(point.peak, 1)}/m²` : null;
  return (
    <figure className={cn("w-full lg:w-80", className)}>
      <figcaption className="flex justify-between gap-3 text-[0.8125rem] text-muted">
        {text ? <span className="num text-ink">{text}</span> : <><span>People out over time</span>{base && <span className="flex items-center gap-1.5"><svg width="16" height="2" aria-hidden><path d="M0 1h16" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" /></svg>baseline</span>}</>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="slider" tabIndex={0} aria-label="Time after the alarm" aria-valuemin={0} aria-valuemax={end} aria-valuenow={point?.t ?? 0} aria-valuetext={text ?? "Use the arrow keys to read values"}
        className="mt-1.5 block h-16 w-full touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={onKey} onBlur={() => setAt(null)}>
        <defs><linearGradient id="out" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-flow)" stopOpacity="0.32" /><stop offset="1" stopColor="var(--color-flow)" stopOpacity="0" /></linearGradient></defs>
        {shown.map((p) => { const h = Math.min(12, (p.peak / 4) * 12); return <rect key={p.t} x={(p.t / end) * W} y={H - h} width={Math.max(1, (step / end) * W - 1)} height={h} fill={densityColor(p.peak)} opacity="0.85" />; })}
        <path d={`${path(shown, end, y)}L${((shown.at(-1)!.t / end) * W).toFixed(1)} ${H - 17}L0 ${H - 17}Z`} fill="url(#out)" />
        {base && <path d={path(base.density_timeseries.filter((p) => p.t <= end), end, y)} fill="none" stroke="var(--color-muted)" strokeWidth="1.3" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        <path d={path(shown, end, y)} fill="none" stroke="var(--color-flow)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {point && <path d={`M${(point.t / end) * W} 0V${H}`} stroke="white" strokeOpacity="0.7" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="num mt-1 flex justify-between text-[0.6875rem] text-muted" aria-hidden><span>0 s</span><span>{end} s</span></div>
    </figure>
  );
}
