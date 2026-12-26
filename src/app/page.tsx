import type { ReactNode } from "react";
import { AuthorLinks } from "@/components/author-links";
import { DemoButton } from "@/components/auth-forms";
import { HeroPlan } from "@/components/landing/hero-plan";
import { Logo } from "@/components/logo";
import type { PlanVenue } from "@/components/plan/types";
import { AUTHOR } from "@/lib/author";
import { BENCHMARKS } from "@/lib/benchmark";
import { crossCheck } from "@/lib/sim/cross-check";
import { formatNumber } from "@/lib/utils";
import { PLANS } from "@/lib/venue";
import { SHORT_NAMES } from "@/lib/venue/names";
import { VENUES, type ScenarioTag, type VenueCode } from "@/lib/venue/types";

const A = ({ href, children }: { href: string; children: ReactNode }) => <a className="underline decoration-white/30 underline-offset-4 hover:text-ink" href={href}>{children}</a>;
const BAR = { BASELINE: "bg-white/35", INTERVENTION: "bg-green", EMERGENCY_CLOSURE: "bg-alert" } as const;

function planOf(code: VenueCode): PlanVenue {
  const v = PLANS[code];
  return { widthMeters: v.width_meters, heightMeters: v.height_meters, walls: v.walls, spaces: v.spaces, exits: v.exits, landmarks: v.landmarks, signage: v.signage, graph: v.graph };
}

const STEPS = [
  ["They see", "A sign counts only when it is near enough, turned towards the reader, inside a view of 120 degrees, and not behind a wall. The blue light on the plan above is where each sign can be read."],
  ["They hesitate", "Someone who finds nothing to go by stops and looks around, longer where more ways meet. Then they follow the crowd or guess."],
  ["They push and give way", "Bodies follow the social force model of Helbing, Farkas and Vicsek (2000). Lanes, queues and jams are not scripted. They come out of a thousand people who want to get somewhere."],
  ["They know, or they do not", "Commuters take the way that is easiest to describe, not the shortest one, after Duckham and Kulik (2003). First-time visitors have only what they can see."],
  ["You change the building", "Drag a new sign onto the plan, turn it, and shut a corridor while people are walking towards it. Then compare the shortest way between two places with the simplest one."],
  ["You measure what it did", "Ten crowds, the same ones before and after, give a difference with a confidence interval instead of a lucky run. Save it, set two experiments side by side, and take the table into your paper as LaTeX or CSV."],
] as const;

export default function Home() {
  const graphT95 = (code: VenueCode, tag: ScenarioTag) => BENCHMARKS[code].find((b) => b.tag === tag)!.metrics.t95_seconds ?? 0;
  const gain = (before: number, after: number) => Math.round(100 * (1 - after / before));
  const sooner = (code: VenueCode) => gain(crossCheck(code, "BASELINE").t95.mean, crossCheck(code, "INTERVENTION").t95.mean);
  const graphSooner = gain(graphT95("ZRH_HB", "BASELINE"), graphT95("ZRH_HB", "INTERVENTION"));
  const lost = (tag: ScenarioTag) => crossCheck("ZRH_HB", tag).wrong.mean;
  const longest = Math.max(...VENUES.flatMap((v) => PLANS[v].scenarios.flatMap((s) => [graphT95(v, s.tag), crossCheck(v, s.tag).t95.mean])));
  return (
    <main>
      <section className="relative min-h-dvh overflow-hidden">
        <HeroPlan venue={planOf("ZRH_HB")} run={{ signs: [], blocked: [] }} />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,var(--color-obsidian)_28%,transparent_62%)] lg:bg-[linear-gradient(to_right,var(--color-obsidian)_22%,rgb(6_8_13/0.7)_42%,transparent_62%)]" />
        <div className="relative mx-auto flex min-h-dvh max-w-[88rem] flex-col px-5 py-6 sm:px-8">
          <Logo />
          <div className="mt-auto max-w-xl pb-8 lg:my-auto lg:pb-16">
            <h1 className="text-[2.6rem] sm:text-6xl">The way out, for someone who has never been here</h1>
            <p className="mt-5 max-w-md text-lg text-muted">Most evacuation models give everyone a map. Here people read signs, miss them, hesitate and follow each other, in two buildings: Zurich HB and Yogyakarta airport.</p>
            <DemoButton size="lg" className="mt-8" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-24 sm:px-8 sm:py-32">
        <h2 className="max-w-2xl text-3xl sm:text-5xl">What two more signs change</h2>
        <p className="mt-5 max-w-2xl text-lg text-muted">
          Two signs are added where strangers find nothing to read. In Yogyakarta, 95% of 1,000 people then leave {sooner("YIA_TERM")}% sooner. In Zurich it is {sooner("ZRH_HB")}%: only {formatNumber(lost("INTERVENTION"), 1)}% instead of {formatNumber(lost("BASELINE"), 1)}% take a wrong turn, but once the signs hang, the last to leave are mostly people who walk slowly, and no sign makes them faster.
        </p>
        <div className="mt-14 grid gap-x-16 gap-y-14 md:grid-cols-2">
          {VENUES.map((code) => (
            <div key={code}>
              <h3 className="text-xl">{SHORT_NAMES[code]}</h3>
              <dl className="mt-5 space-y-5">
                {PLANS[code].scenarios.map((s) => {
                  const { t95 } = crossCheck(code, s.tag);
                  const graph = graphT95(code, s.tag);
                  return (
                    <div key={s.tag}>
                      <div className="flex items-baseline justify-between gap-4"><dt>{s.name}</dt><dd className="num text-lg whitespace-nowrap">{formatNumber(t95.mean)} s <span className="text-sm text-muted">± {formatNumber(t95.sd)}</span></dd></div>
                      <div className="relative mt-2 h-1.5 rounded-full bg-white/6" aria-hidden>
                        <div className={`h-full rounded-full ${BAR[s.tag]}`} style={{ width: `${(100 * t95.mean) / longest}%` }} />
                        <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink" style={{ left: `${(100 * graph) / longest}%` }} />
                      </div>
                      <p className="num mt-1.5 text-right text-xs text-muted">graph model {formatNumber(graph)} s</p>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </div>
        <p className="mt-10 max-w-2xl text-sm text-muted">Time until 95% are out, mean and standard deviation of {crossCheck("ZRH_HB", "BASELINE").crowds} simulated crowds. The white mark is a second, simpler model on the same plan. Both find a gain in Yogyakarta, and both find that a closed exit costs the most time. For Zurich the simpler one promises a gain of {graphSooner}%, while the simulation finds only {sooner("ZRH_HB")}%.</p>
      </section>

      <section className="border-t bg-white/[0.015]">
        <dl className="mx-auto max-w-5xl px-5 py-20 sm:px-8 sm:py-24">
          {STEPS.map(([title, text]) => <div key={title} className="grid gap-x-10 gap-y-2 border-t py-7 first:border-t-0 md:grid-cols-[16rem_1fr]"><dt className="text-xl font-semibold tracking-tight">{title}</dt><dd className="max-w-2xl text-muted">{text}</dd></div>)}
        </dl>
      </section>

      <footer className="border-t">
        <div className="mx-auto grid max-w-5xl items-start gap-x-14 gap-y-12 px-5 py-20 sm:px-8 md:grid-cols-2">
          <div>
            <h2 className="text-2xl">What this is not</h2>
            <p className="mt-4 max-w-md text-muted">The plans are schematics after the real buildings, not surveys, and the crowd is made of published relations and stated assumptions. Use it to compare designs, never as a safety assessment. An independent project, not affiliated with ETH Zurich, SBB or the airport.</p>
            <p className="mt-4 max-w-md text-sm text-muted">Sources: <A href="https://doi.org/10.1038/35035023">Helbing, Farkas and Vicsek (2000)</A>, <A href="https://doi.org/10.1007/978-3-540-39923-0_12">Duckham and Kulik (2003)</A>, Weidmann (1993), <A href="https://arxiv.org/abs/physics/0702004">Seyfried et al. on bottlenecks</A>.</p>
          </div>
          <div>
            <p className="px-3 text-muted">Designed and built by</p>
            <p className="px-3 text-3xl font-semibold tracking-tight">{AUTHOR.name}</p>
            <AuthorLinks className="mt-4 divide-y divide-white/8" />
          </div>
        </div>
      </footer>
    </main>
  );
}
