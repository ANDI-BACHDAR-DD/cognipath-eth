"use client";

import { ArrowDownUp, CornerUpLeft, CornerUpRight, Flag, MapPin, MoveUp, Shuffle, Spline } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { Select } from "@/components/ui/select";
import type { Route, RoutePair, RouteStep } from "@/lib/routes";
import type { StudioVenue } from "@/lib/studio";
import { cn, formatNumber } from "@/lib/utils";

const STEPS: Record<RouteStep["action"], [icon: ReactNode, text: string]> = {
  start: [<MapPin key="i" />, "Start"], straight: [<MoveUp key="i" />, "Straight on"], left: [<CornerUpLeft key="i" />, "Turn left"], right: [<CornerUpRight key="i" />, "Turn right"], bend: [<Spline key="i" />, "Follow the bend"], arrive: [<Flag key="i" />, "You are there"],
};
const ROWS: readonly { name: string; of: (r: Route) => number; digits: number; unit: string; hint?: string }[] = [
  { name: "Distance", of: (r) => r.metres, digits: 0, unit: "m" },
  { name: "Turns", of: (r) => r.turns, digits: 0, unit: "" },
  { name: "Junctions", of: (r) => r.junctions, digits: 0, unit: "", hint: "Places where there is more than one way on" },
  { name: "Cognitive load", of: (r) => r.load, digits: 1, unit: "/10", hint: "Slots of instruction after Duckham and Kulik (2003), eased by landmarks in view, on a scale from 0 to 10" },
  { name: "First visit", of: (r) => r.seconds, digits: 0, unit: "s", hint: "Walking at 1.15 m/s, with a stop at every junction where no sign points the right way" },
];

export type RoutesProps = { venue: StudioVenue; from: string; to: string; pair: RoutePair | null; onChange: (from: string, to: string) => void; onExample: () => void };

/** The shortest way beside the one that is easiest to describe. */
export function RoutesPanel({ venue, from, to, pair, onChange, onExample }: RoutesProps) {
  const [shown, setShown] = useState<"shortest" | "simplest">("simplest");
  const option = (kind: "junction" | "exit") => venue.graph.nodes.filter((n) => n.kind === kind).map((n) => ({ value: n.id, name: n.label })).sort((a, b) => a.name.localeCompare(b.name));
  const places = [{ group: "Places", options: option("junction") }, { group: "Exits", options: option("exit") }];
  const longer = pair && Math.round(pair.simplest.metres - pair.shortest.metres);
  return (
    <div className="space-y-5">
      <div className="relative space-y-3">
        <Select label="From" value={from} options={places} onChange={(id) => onChange(id, to)} />
        <Select label="To" value={to} options={places} onChange={(id) => onChange(from, id)} />
        <Button variant="ghost" size="icon" className="absolute top-[3.9rem] right-0 size-8" aria-label="Swap start and destination" title="Swap" onClick={() => onChange(to, from)}><ArrowDownUp /></Button>
        <p className="text-sm text-muted">Or press two places on the plan.</p>
      </div>
      {pair ? (
        <>
          <table className="w-full text-sm">
            <thead><tr className="text-left align-bottom">
              <td />
              <th scope="col" className="pb-2 pl-2 text-right font-medium"><svg viewBox="0 0 44 8" className="mb-1.5 ml-auto h-2 w-11" aria-hidden><path d="M3 4h40" stroke="white" strokeWidth="3.5" strokeDasharray="0.1 7" strokeLinecap="round" /></svg>Shortest</th>
              <th scope="col" className="pb-2 pl-2 text-right font-medium"><span className="mb-1.5 ml-auto block h-2 w-11 rounded-full bg-flow/70" aria-hidden />Simplest</th>
            </tr></thead>
            <tbody>
              {ROWS.map((row) => {
                const [a, b] = [row.of(pair.shortest), row.of(pair.simplest)].map((v) => Number(v.toFixed(row.digits))) as [number, number];
                const cell = (mine: number, other: number) => <td className={cn("num py-1.5 pl-2 text-right whitespace-nowrap", mine < other ? "font-medium text-green" : "")}>{formatNumber(mine, row.digits)}<span className="text-muted">{row.unit && ` ${row.unit}`}</span></td>;
                return <tr key={row.name} className="border-t" title={row.hint}><th scope="row" className="py-1.5 text-left font-normal text-muted">{row.name}</th>{cell(a, b)}{cell(b, a)}</tr>;
              })}
            </tbody>
          </table>
          <p className="text-sm text-muted">{pair.same ? "Here the shortest way is also the easiest to describe." : `${longer ? `${longer} m longer` : "Hardly longer"}, and ${formatNumber(pair.shortest.turns - pair.simplest.turns)} fewer ${pair.shortest.turns - pair.simplest.turns === 1 ? "turn" : "turns"} to remember.`}</p>
          <section aria-label="Directions">
            {!pair.same && <Segments label="Directions for" value={shown} options={[{ value: "simplest", name: "Simplest" }, { value: "shortest", name: "Shortest" }]} onChange={setShown} />}
            <ol className="mt-3 space-y-2.5">
              {pair[shown].steps.map((s) => {
                const [icon, text] = STEPS[s.action];
                return (
                  <li key={s.node} className="flex gap-3 text-sm [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-flow">
                    {icon}<span className="min-w-0 flex-1"><span className={cn(s.action === "straight" ? "text-muted" : "font-medium")}>{text}</span><span className="block text-[0.8125rem] text-muted">{s.at}{s.landmark && s.action !== "arrive" && `, ${s.landmark} in view`}</span></span>
                    {s.slots > 0 && <span className="num text-[0.8125rem] text-muted" title="Slots of instruction">{formatNumber(s.slots, 1)}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      ) : <p className="rounded-xl bg-white/5 px-4 py-3 text-sm">{from === to ? "Start and destination are the same place." : "There is no open way between these two places."}</p>}
      <Button variant="outline" size="sm" className="w-full" onClick={onExample}><Shuffle aria-hidden />Where the two differ most</Button>
      <details className="border-t pt-4 text-sm">
        <summary className="font-medium text-muted hover:text-ink">How this is computed</summary>
        <div className="mt-2 space-y-2 text-muted">
          <p>The shortest way minimises metres (Dijkstra). The simplest way minimises the slots that its instructions need, after Duckham and Kulik (2003): 1 for straight on, 4 for a bend, 6 for a turn at a T-junction, and 5 plus the number of branches at any other junction.</p>
          <p>Two things are ours: a landmark in view takes up to half of the effort out of a turn, and s slots are a load of 10 s / (s + 20).</p>
          <p>Closed exits, barred corridors and signs you add count here too.</p>
        </div>
      </details>
    </div>
  );
}
