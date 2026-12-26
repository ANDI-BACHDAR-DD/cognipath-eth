"use client";

import type { ReactNode } from "react";
import type { MetricsSummary } from "@/lib/benchmark/types";
import type { Telemetry } from "@/lib/sim/engine";
import { cn, formatNumber } from "@/lib/utils";

const Item = ({ name, hint, value, unit, below, tone }: { name: string; hint: string; value: ReactNode; unit?: string; below: string; tone?: string }) => (
  <div title={hint} className="min-w-0">
    <dt className="text-[0.8125rem] whitespace-nowrap text-muted">{name}</dt>
    <dd className={cn("num mt-0.5 text-[1.6rem] leading-tight font-medium whitespace-nowrap", tone)}>{value}{unit && <span className="ml-1 text-sm font-normal text-muted">{unit}</span>}</dd>
    <dd className="num text-xs whitespace-nowrap text-muted">{below}</dd>
  </div>
);

/** The running simulation, with what the graph model says about the same scenario below each number. */
export function Metrics({ now, graph, className }: { now: Telemetry; graph: MetricsSummary | null; className?: string }) {
  const beside = (value: number | null | undefined, digits = 0) => (value == null ? "\u00a0" : `graph ${formatNumber(value, digits)}`);
  const t95 = now.t95 ?? now.projected;
  return (
    <dl className={cn("grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:flex lg:gap-7", className)}>
      <Item name="People out" hint="The share of the people who have left the building" value={formatNumber(now.outPct)} unit="%" below={`${formatNumber(now.out)} of ${formatNumber(now.people)}`} />
      <Item name={now.t95 === null ? "95% out, projected" : "95% are out after"} hint="T95. Until it is reached, the rest is projected from the flow of the last 15 seconds" value={t95 === null ? "–" : `${now.t95 === null ? "~" : ""}${formatNumber(t95)}`} unit={t95 === null ? "" : "s"} below={beside(graph?.t95_seconds)} />
      <Item name="Densest place" hint="The highest local density right now, after Helbing et al. (2007) with R = 1 m. Its highest value so far stands below" value={formatNumber(now.density, 1)} unit="/m²" below={`peak ${formatNumber(now.peak, 1)}`} tone={now.density > 4 ? "text-alert" : ""} />
      <Item name="Wrong turns" hint="People who at least once walked to a closed exit, away from the one they were looking for, or had to turn back" value={formatNumber(now.wrongPct, 1)} unit="%" below={beside(graph?.wrong_turn_rate_pct, 1)} />
      <Item name="Stopped to look" hint="People who stood still at a junction because they saw nothing to go by" value={formatNumber(now.pausedPct, 1)} unit="%" below={now.hesitating ? `${now.hesitating} right now` : beside(graph?.hesitation_rate_pct, 1)} />
      <Item name="Cognitive load" hint="Effort per decision: slots of instruction after Duckham and Kulik (2003), halved where something guides" value={formatNumber(now.load, 2)} unit="of 10" below={beside(graph?.mean_cognitive_load, 2)} />
    </dl>
  );
}
