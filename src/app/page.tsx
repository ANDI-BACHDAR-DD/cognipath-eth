import type { ReactNode } from "react";
import { AuthorLinks } from "@/components/author-links";
import { DemoButton } from "@/components/auth-forms";
import { HeroPlan } from "@/components/landing/hero-plan";
import { Logo } from "@/components/logo";
import type { PlanVenue } from "@/components/plan/types";
import { AUTHOR } from "@/lib/author";
import { BENCHMARKS } from "@/lib/benchmark";
import { formatNumber } from "@/lib/utils";
import { PLANS } from "@/lib/venue";
import { SHORT_NAMES } from "@/lib/venue/names";
import { VENUES, type VenueCode } from "@/lib/venue/types";

const A = ({ href, children }: { href: string; children: ReactNode }) => <a className="underline decoration-white/30 underline-offset-4 hover:text-ink" href={href}>{children}</a>;
const BAR = { BASELINE: "bg-white/35", INTERVENTION: "bg-green", EMERGENCY_CLOSURE: "bg-alert" } as const;

function planOf(code: VenueCode): PlanVenue {
  const v = PLANS[code];
  return { widthMeters: v.width_meters, heightMeters: v.height_meters, walls: v.walls, spaces: v.spaces, exits: v.exits, landmarks: v.landmarks, signage: v.signage, graph: v.graph };
}

const STEPS = [
  ["They see", "A sign counts only when it is near enough, turned towards the reader, inside a view of 120 degrees, and not behind a wall. The light on the plan above is where each sign can be read."],
  ["They hesitate", "Someone who finds nothing to go by stops and looks around, longer where more ways meet. Then they follow the crowd or guess."],
  ["They know, or they do not", "Commuters take the way that is easiest to describe, not the shortest one, after Duckham and Kulik (2003). First-time visitors have only what they can see."],
] as const;

export default function Home() {
  const longest = Math.max(...VENUES.flatMap((v) => BENCHMARKS[v].map((b) => b.metrics.t95_seconds ?? 0)));
  const share = (code: VenueCode) => { const [before, after] = BENCHMARKS[code].map((b) => b.metrics.t95_seconds ?? 0); return Math.round(100 * (1 - after! / before!)); };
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
        <h2 className="max-w-2xl text-3xl sm:text-5xl">Two more signs, no concrete moved</h2>
        <p className="mt-5 max-w-xl text-lg text-muted">In the reference model, 95% of 1,000 people leave {share("ZRH_HB")}% sooner in Zurich and {share("YIA_TERM")}% sooner in Yogyakarta when two signs are added where strangers find nothing to read.</p>
        <div className="mt-14 grid gap-x-16 gap-y-14 md:grid-cols-2">
          {VENUES.map((code) => (
            <div key={code}>
              <h3 className="text-xl">{SHORT_NAMES[code]}</h3>
              <dl className="mt-5 space-y-4">
                {PLANS[code].scenarios.map((s) => {
                  const { t95_seconds: t95, sd } = BENCHMARKS[code].find((b) => b.tag === s.tag)!.metrics;
                  return (
                    <div key={s.tag}>
                      <div className="flex items-baseline justify-between gap-4"><dt>{s.name}</dt><dd className="num text-lg">{formatNumber(t95 ?? 0)} s <span className="text-sm text-muted">± {formatNumber(sd.t95_seconds)}</span></dd></div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-white/6" aria-hidden><div className={`h-full rounded-full ${BAR[s.tag]}`} style={{ width: `${(100 * (t95 ?? 0)) / longest}%` }} /></div>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </div>
        <p className="mt-10 text-sm text-muted">Time until 95% are out. Mean and standard deviation of {BENCHMARKS.ZRH_HB[0]!.metrics.replications} simulated crowds.</p>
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
            <p className="mt-4 max-w-md text-sm text-muted">Sources: <A href="https://doi.org/10.1007/978-3-540-39923-0_12">Duckham and Kulik (2003)</A>, Weidmann (1993), <A href="https://arxiv.org/abs/physics/0702004">Seyfried et al. on bottlenecks</A>.</p>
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
