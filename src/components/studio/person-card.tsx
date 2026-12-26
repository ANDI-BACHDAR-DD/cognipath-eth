"use client";

import { Landmark, Signpost, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AgentState, Kind } from "@/lib/sim/constants";
import type { Portrait } from "@/lib/sim/engine";
import { cn, formatNumber } from "@/lib/utils";

export const KIND_NAMES: Record<Kind, string> = { commuter: "Knows the building", tourist: "First time here", elderly: "Slower, avoids escalators" };
const KIND_TONE: Record<Kind, string> = { commuter: "bg-commuter", tourist: "bg-tourist", elderly: "bg-elderly" };
const STATE_NAMES: Record<AgentState, [name: string, tone: string]> = {
  WAITING: ["Has not reacted yet", "bg-white/10 text-ink"], NAVIGATING: ["Walking", "bg-flow/18 text-[#a5dffb]"], SCANNING_SIGNAGE: ["Reading a sign", "bg-tourist/22 text-[#d6cbff]"],
  HESITATING: ["Looking around", "bg-alert/22 text-alert-text"], HERDING: ["Following the crowd", "bg-elderly/18 text-[#fde08a]"], OUT: ["Out of the building", "bg-green/18 text-[#a7f3d0]"],
};

/** What one person knows, sees and does. Four places in the working memory, and empty ones stay visible. */
export function PersonCard({ person, onClose }: { person: Portrait; onClose: () => void }) {
  const [state, tone] = STATE_NAMES[person.state];
  const facts = [
    ["Speed", `${formatNumber(person.speed, 2)} m/s`], ["Density around", `${formatNumber(person.density, 1)} /m²`], ["Heading for", person.target ?? (person.state === "WAITING" ? "nothing yet" : "no idea, guessing")],
    ["Decisions so far", formatNumber(person.decisions)], ["Load per decision", person.decisions ? `${formatNumber(person.load, 1)} of 10` : "–"], ["Took a wrong turn", person.wrong ? "yes" : "no"],
  ] as const;
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-medium"><span className={cn("size-2.5 rounded-full", KIND_TONE[person.kind])} />{KIND_NAMES[person.kind]}</p>
          <p className="num mt-0.5 text-sm text-muted">Person {person.index + 1}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Stop following" title="Stop following (Esc)" onClick={onClose}><X /></Button>
      </div>
      <p className={cn("inline-block rounded-full px-3 py-1 text-sm font-medium", tone)}>{state}</p>
      <dl className="space-y-1.5 text-sm">{facts.map(([name, value]) => <div key={name} className="flex justify-between gap-4"><dt className="text-muted">{name}</dt><dd className="num text-right">{value}</dd></div>)}</dl>
      <div>
        <h3 className="text-sm font-medium text-muted">Working memory</h3>
        {person.kind === "tourist" ? (
          <ol className="mt-2 space-y-1.5">
            {Array.from({ length: 4 }, (_, k) => {
              const item = person.memory[k];
              return <li key={k} className={cn("flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm", item ? "bg-white/8" : "border border-dashed border-white/12 text-muted")} style={item && { opacity: 1 - k * 0.17 }}>{item ? <>{item.kind === "sign" ? <Signpost className="size-4 text-flow" aria-label="Sign" /> : <Landmark className="size-4 text-elderly" aria-label="Landmark" />}{item.name}</> : "empty"}</li>;
            })}
          </ol>
        ) : <p className="mt-1.5 text-sm text-muted">Does not need signs. This person takes the way that is easiest to describe.</p>}
      </div>
      {person.knowsClosed.length > 0 && <p className="text-sm text-alert-text">Has seen that this is closed: {person.knowsClosed.join(", ")}</p>}
    </div>
  );
}
