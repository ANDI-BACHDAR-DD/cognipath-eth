"use client";

import { Bar, BarChart, CartesianGrid, ErrorBar, Line, LineChart, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis, type BarShapeProps } from "recharts";
import type { ReactNode } from "react";
import type { Difference } from "@/lib/experiment/stats";
import type { Experiment } from "@/lib/experiment/types";
import { formatNumber } from "@/lib/utils";

/** A and B keep their colours everywhere. Checked for colour-blind readers against the panel. */
export const TONES = { a: "#e8761a", b: "#0ea5e9" } as const;
const TICK = { fill: "var(--color-muted)", fontSize: 12 } as const;
const GRID = "rgb(255 255 255 / 0.08)";

export const Key = ({ side, line = false }: { side: "a" | "b"; line?: boolean }) => <span aria-hidden className={line ? "inline-block h-0.5 w-4 rounded-full align-middle" : "inline-block size-2.5 rounded-[3px]"} style={{ background: TONES[side] }} />;
const Tip = ({ title, rows }: { title: ReactNode; rows: { side: "a" | "b"; value: string }[] }) => (
  <div className="glass-solid rounded-lg px-3 py-2 text-[0.8125rem]"><p className="text-muted">{title}</p>{rows.map((r) => <p key={r.side} className="mt-0.5 flex items-center gap-2"><Key side={r.side} line /><span className="num font-medium text-ink">{r.value}</span><span className="text-muted">{r.side.toUpperCase()}</span></p>)}</div>
);

type Point = { t: number; a: number | null; b: number | null };
/** Two curves over the time since the alarm. The shorter one ends where everyone is out. */
export function Curves({ a, b, of, unit, digits, max }: { a: Experiment; b: Experiment; of: "evacuated_pct" | "peak"; unit: string; digits: number; max?: number }) {
  const [x, y] = [a.metrics.density_timeseries, b.metrics.density_timeseries];
  const data = Array.from({ length: Math.max(x.length, y.length) }, (_, k): Point => ({ t: k * 5, a: x[k]?.[of] ?? null, b: y[k]?.[of] ?? null }));
  // Half steps for density, quarters for shares.
  const top = max ?? Math.max(0.5, Math.ceil(Math.max(...data.map((p) => Math.max(p.a ?? 0, p.b ?? 0))) * 2) / 2);
  const ticks = of === "peak" ? Array.from({ length: Math.round(top / 0.5) + 1 }, (_, k) => k * 0.5) : [0, 25, 50, 75, 100];
  const value = (v: number | null) => (v === null ? "everyone is out" : `${formatNumber(v, digits)}${unit}`);
  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="t" type="number" domain={[0, "dataMax"]} tick={TICK} tickLine={false} axisLine={{ stroke: GRID }} tickFormatter={(t: number) => `${t} s`} minTickGap={36} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} domain={[0, top]} ticks={ticks} interval="preserveStartEnd" tickFormatter={(v: number) => (of === "peak" ? formatNumber(v, 1) : `${v}%`)} />
          <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.5)", strokeWidth: 1 }} isAnimationActive={false} content={({ active, payload }) => { const p = payload?.[0]?.payload as Point | undefined; return active && p ? <Tip title={`${p.t} s after the alarm`} rows={[{ side: "a", value: value(p.a) }, { side: "b", value: value(p.b) }]} /> : null; }} />
          {(["a", "b"] as const).map((side) => <Line key={side} dataKey={side} name={side.toUpperCase()} type="monotone" stroke={TONES[side]} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={{ r: 4, stroke: "#0f1520", strokeWidth: 2 }} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

type Row = { side: "a" | "b"; mean: number; sd: number; label: string };
const Shape = (props: BarShapeProps) => <Rectangle {...props} radius={[0, 4, 4, 0]} fill={TONES[(props.payload as Row).side]} />;
/** One measure as two bars. The whisker is one standard deviation between crowds. */
export function Bars({ d }: { d: Difference }) {
  const data: Row[] = (["a", "b"] as const).flatMap((side) => { const s = d[side]; return s ? [{ side, mean: s.mean, sd: s.sd, label: `${side.toUpperCase()}  ${formatNumber(s.mean, d.digits)}` }] : []; });
  const top = Math.max(...data.map((r) => r.mean + r.sd));
  return (
    <div className="h-28">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap={8} accessibilityLayer>
          <XAxis type="number" domain={[0, top || 1]} hide />
          <YAxis type="category" dataKey="label" width={70} tick={{ fill: "var(--color-ink)", fontSize: 13 }} tickLine={false} axisLine={{ stroke: GRID }} />
          <Tooltip cursor={{ fill: "rgb(255 255 255 / 0.04)" }} isAnimationActive={false} content={({ active, payload }) => { const r = payload?.[0]?.payload as Row | undefined; return active && r ? <Tip title={d.name} rows={[{ side: r.side, value: `${formatNumber(r.mean, d.digits)} ± ${formatNumber(r.sd, d.digits)} ${d.unit}` }]} /> : null; }} />
          <Bar dataKey="mean" barSize={20} isAnimationActive={false} shape={Shape}>
            <ErrorBar dataKey="sd" width={8} strokeWidth={1.5} stroke="var(--color-ink)" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
