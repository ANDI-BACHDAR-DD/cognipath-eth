"use client";

import { DoorClosed, DoorOpen, Landmark as LandmarkIcon, Signpost } from "lucide-react";
import type { ReactNode } from "react";
import type { Report, Selection } from "@/components/plan/types";
import type { StudioRun, StudioVenue } from "@/lib/studio";
import { cn, formatNumber } from "@/lib/utils";

const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"] as const;
const facing = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;
const Facts = ({ items }: { items: readonly (readonly [name: string, value: string])[] }) => (
  <dl className="mt-1 mb-1.5 space-y-0.5 text-[0.8125rem] text-muted">{items.map(([name, value]) => <div key={name} className="flex justify-between gap-4"><dt>{name}</dt><dd className="num text-ink">{value}</dd></div>)}</dl>
);

/** Everything on the plan as a list, so that nothing can be reached only by hitting it on the canvas. */
export function PlanPanel({ venue, run, report, selection, onSelect }: { venue: StudioVenue; run: StudioRun; report: Report | null; selection: Selection | null; onSelect: (selection: Selection | null) => void }) {
  const exitName = (id: string) => venue.exits.find((e) => e.id === id)?.label ?? id;
  const row = (item: Selection, name: ReactNode, side: ReactNode, facts: readonly (readonly [string, string])[]) => {
    const chosen = selection?.kind === item.kind && selection.id === item.id;
    return (
      <li key={item.id} className={cn("rounded-xl px-3 transition-colors", chosen ? "bg-white/8" : "hover:bg-white/4")}>
        <button type="button" aria-expanded={chosen} onClick={() => onSelect(chosen ? null : item)} className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm"><span className="min-w-0 truncate">{name}</span><span className="num shrink-0 text-[0.8125rem] text-muted">{side}</span></button>
        {chosen && <Facts items={facts} />}
      </li>
    );
  };
  const group = (icon: ReactNode, title: string, rows: ReactNode) => (
    <section><h3 className="flex items-center gap-2 text-sm font-medium text-muted [&_svg]:size-4">{icon}{title}</h3><ul className="-mx-3 mt-1">{rows}</ul></section>
  );
  return (
    <div className="space-y-5">
      {group(<DoorOpen />, "Exits, and how many left there", venue.exits.map((e) => {
        const closed = e.is_blocked || run.blocked.includes(e.id);
        return row({ kind: "exit", id: e.id }, <span className={cn(closed && "text-alert-text")}>{closed && <DoorClosed className="mr-1.5 inline size-4 align-[-3px]" aria-hidden />}{e.label}{closed && ", closed"}</span>, formatNumber(report?.leftBy[e.id] ?? 0),
          [["Width", `${formatNumber(e.width, 1)} m`], ["Opens to", facing(e.outward_deg)], ["Kind", e.kind]]);
      }))}
      {group(<Signpost />, "Signs, and how many read them", [...run.signs.map((s, k) => ({ s, k: venue.signage.length + k, added: true })), ...venue.signage.map((s, k) => ({ s, k, added: false }))].map(({ s, k, added }) =>
        row({ kind: "sign", id: s.id }, <>{added && <span className="mr-1.5 text-green">New</span>}{s.label}</>, formatNumber(report?.readers[k] ?? 0), [["Points to", exitName(s.target_exit_id)], ["Faces", facing(s.angle_deg)], ["Legible from", `${s.range_m} m`]])))}
      {group(<LandmarkIcon />, "Landmarks", venue.landmarks.map((l) =>
        row({ kind: "landmark", id: l.id }, l.name, formatNumber((l.visual_salience + l.structural_salience) / 2, 2), [["Visual salience", formatNumber(l.visual_salience, 2)], ["Structural salience", formatNumber(l.structural_salience, 2)]])))}
    </div>
  );
}
