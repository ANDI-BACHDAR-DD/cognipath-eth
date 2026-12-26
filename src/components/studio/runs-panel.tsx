"use client";

import { motion } from "framer-motion";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import type { StudioRun } from "@/lib/studio";
import { cn, formatNumber } from "@/lib/utils";
import { SPRING } from "./motion";

export type Population = { agents: number; commuter: number; tourist: number; seed: number };
export const elderlyOf = (p: Population) => 100 - p.commuter - p.tourist;
const pct = (n: number) => `${n}%`;

export function RunsPanel({ runs, run, changed, onRun, population, onPopulation }: { changed: boolean; runs: readonly StudioRun[]; run: StudioRun; onRun: (id: string) => void; population: Population; onPopulation: (population: Population) => void }) {
  const set = (change: Partial<Population>) => onPopulation({ ...population, ...change });
  return (
    <div className="space-y-5">
      <ul className="-mx-2 space-y-1">
        {runs.map((r) => (
          <li key={r.id}>
            <button type="button" aria-pressed={r.id === run.id} onClick={() => onRun(r.id)} className={cn("relative flex w-full items-baseline justify-between gap-3 rounded-xl px-3 py-2.5 text-left font-medium transition-colors", r.id === run.id ? "text-ink" : "text-muted hover:bg-white/5 hover:text-ink")}>
              {r.id === run.id && <motion.span layoutId="run" transition={SPRING} className="absolute inset-0 rounded-xl bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]" />}
              <span className="relative">{r.name}</span>{changed && r.id === run.id && <span className="relative text-[0.8125rem] font-normal text-elderly">changed</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">{run.description}</p>
      <div className="space-y-2 border-t pt-4">
        <Slider label="People" value={population.agents} min={100} max={1000} step={50} format={(v) => formatNumber(v)} onChange={(agents) => set({ agents })} />
        <Slider label="Know the building" tone="var(--color-commuter)" value={population.commuter} min={0} max={100} step={5} format={pct} onChange={(commuter) => set({ commuter, tourist: Math.min(population.tourist, 100 - commuter) })} />
        <Slider label="First time here" tone="var(--color-tourist)" value={population.tourist} min={0} max={100} step={5} format={pct} onChange={(tourist) => set({ tourist, commuter: Math.min(population.commuter, 100 - tourist) })} />
        <div className="flex items-center justify-between pt-1 text-sm"><span className="flex items-center gap-2"><span className="size-2 rounded-full bg-elderly" />Slower, avoid escalators</span><span className="num">{elderlyOf(population)}%</span></div>
        <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => set({ seed: population.seed + 1 })}><Shuffle aria-hidden />Another crowd</Button>
      </div>
      <details className="border-t pt-4 text-sm">
        <summary className="font-medium text-muted hover:text-ink">Where these numbers come from</summary>
        <div className="mt-2 space-y-2 text-muted">
          <p>What moves on the plan is a social force simulation after Helbing, Farkas and Vicsek (2000). It is one crowd, so another one gives slightly different numbers.</p>
          <p>“Graph” is a second, simpler model: people walk along the paths of the plan and queue at doors. Its numbers are means of {run.metrics.replications} crowds of {formatNumber(run.agents)} people. Where the two agree, the result does not hang on one way of modelling.</p>
          <p>As soon as you change the plan or the crowd, the graph model has nothing to say about it, and its numbers disappear.</p>
          <p>The plan is a schematic, not a survey, and the habits of the crowd are assumptions. Compare scenarios with each other. Do not read them as a forecast for the real building.</p>
        </div>
      </details>
    </div>
  );
}
