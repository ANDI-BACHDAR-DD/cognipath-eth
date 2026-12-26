"use client";

import type { MetricsSummary } from "@/lib/benchmark/types";
import { cn, formatNumber } from "@/lib/utils";
import { AnimatedNumber } from "./animated-number";
import { compare, type MetricKey } from "./compare";

const METRICS: readonly { key: MetricKey; name: string; unit: string; digits: number; hint: string }[] = [
  { key: "t95_seconds", name: "95% are out after", unit: "s", digits: 0, hint: "T95: the time until 95% of the people have left the building" },
  { key: "mean_evac_seconds", name: "Mean way out", unit: "s", digits: 0, hint: "The mean time from the alarm to the exit" },
  { key: "wrong_turn_rate_pct", name: "Wrong turns", unit: "%", digits: 1, hint: "People who at least once walked to a closed exit, away from the one they were looking for, or had to turn back" },
  { key: "hesitation_rate_pct", name: "Stopped to look", unit: "%", digits: 1, hint: "People who stood still at a junction because they saw nothing to go by" },
  { key: "peak_density_pax_m2", name: "Peak density", unit: "/m²", digits: 2, hint: "The fullest four metres of any path. Directly at a door it is higher than this mean" },
  { key: "mean_cognitive_load", name: "Cognitive load", unit: "of 10", digits: 2, hint: "Effort per decision: slots of instruction after Duckham and Kulik (2003), halved where something guides" },
];

export function Metrics({ metrics, base, className }: { metrics: MetricsSummary; base: MetricsSummary | null; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:flex lg:gap-7", className)}>
      {METRICS.map(({ key, name, unit, digits, hint }) => {
        const value = metrics[key];
        const change = base && compare(key, metrics, base);
        return (
          <div key={key} title={hint} className="min-w-0">
            <dt className="text-[0.8125rem] whitespace-nowrap text-muted">{name}</dt>
            <dd className="num mt-0.5 text-[1.6rem] leading-tight font-medium whitespace-nowrap">
              {value === null ? "never" : <><AnimatedNumber value={value} digits={digits} /><span className="ml-1 text-sm font-normal text-muted">{unit}</span></>}
            </dd>
            <dd className={cn("num text-xs whitespace-nowrap", !change || change.verdict === "unclear" ? "text-muted" : change.verdict === "better" ? "text-green" : "text-alert-text")}>
              {!change ? `± ${formatNumber(metrics.sd[key], digits)}` : change.verdict === "unclear" ? "no clear change" : `${change.delta > 0 ? "+" : "−"}${formatNumber(Math.abs(change.delta), digits)}, ${change.verdict}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
