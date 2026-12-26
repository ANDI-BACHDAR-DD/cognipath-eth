"use client";

import { motion } from "framer-motion";
import type { StudioRun } from "@/lib/studio";
import { cn, formatNumber } from "@/lib/utils";
import { SPRING } from "./motion";

const MIX = [["commuter", "know the building", "bg-commuter"], ["tourist", "first time here", "bg-tourist"], ["elderly", "slower, avoid escalators", "bg-elderly"]] as const;

export function RunsPanel({ runs, run, onRun }: { runs: readonly StudioRun[]; run: StudioRun; onRun: (id: string) => void }) {
  return (
    <div className="space-y-5">
      <ul className="-mx-2 space-y-1">
        {runs.map((r) => (
          <li key={r.id}>
            <button type="button" aria-pressed={r.id === run.id} onClick={() => onRun(r.id)} className={cn("relative flex w-full items-baseline justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", r.id === run.id ? "text-ink" : "text-muted hover:bg-white/5 hover:text-ink")}>
              {r.id === run.id && <motion.span layoutId="run" transition={SPRING} className="absolute inset-0 rounded-xl bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]" />}
              <span className="relative font-medium">{r.name}</span>
              <span className="num relative text-sm">{r.metrics.t95_seconds === null ? "never" : `${formatNumber(r.metrics.t95_seconds)} s`}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">{run.description}</p>
      <div>
        <p className="text-sm"><span className="num mr-1">{formatNumber(run.agents)}</span>people</p>
        <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>{MIX.map(([key, , color]) => <span key={key} className={color} style={{ width: `${run[key]}%` }} />)}</div>
        <ul className="mt-2.5 space-y-1 text-sm">
          {MIX.map(([key, name, color]) => <li key={key} className="flex items-center gap-2"><span className={cn("size-2 rounded-full", color)} /><span className="num w-9">{run[key]}%</span><span className="text-muted">{name}</span></li>)}
        </ul>
      </div>
      <details className="group border-t pt-4 text-sm">
        <summary className="font-medium text-muted hover:text-ink">Where these numbers come from</summary>
        <div className="mt-2 space-y-2 text-muted">
          <p>Each is the mean of {run.metrics.replications} runs of a reference model with different crowds. People walk along the paths of the plan, slow down with density after Weidmann (1993), queue at doors at 1.3 people per second and metre, and find their way by signs in view, exits in sight, or what they know.</p>
          <p>The plan is a schematic, not a survey, and the habits of the crowd are assumptions. Compare scenarios with each other. Do not read them as a forecast for the real building.</p>
        </div>
      </details>
    </div>
  );
}
