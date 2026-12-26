"use client";

import { Landmark as LandmarkIcon, FlaskConical, RotateCcw, Signpost, Trash2, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { Item, PlanHandle, Selection } from "@/components/plan/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import type { Corridor } from "@/lib/closures";
import type { StudioVenue } from "@/lib/studio";
import { cn, formatNumber } from "@/lib/utils";
import type { Place } from "@/lib/venue/place";
import type { Landmark, Sign } from "@/lib/venue/types";
import type { Draft } from "./draft";
import { facing } from "./plan-panel";

export type EditProps = {
  venue: StudioVenue; draft: Draft; corridors: readonly Corridor[]; selection: Selection | null; plan: RefObject<PlanHandle | null>;
  changed: boolean; canUndo: boolean; message: string | null;
  /** A new item as it would be at some place, or null when the plan is full. */
  fresh: (kind: Item["kind"]) => Item | null;
  onAdd: (item: Item, place: Place | null) => void;
  onSelect: (selection: Selection) => void;
  onSign: (id: string, change: Partial<Sign>, about?: string) => void;
  onLandmark: (id: string, change: Partial<Landmark>, about?: string) => void;
  onRemove: (id: string) => void; onToggle: (kind: "exit" | "corridor", id: string) => void; onUndo: () => void; onReset: () => void; onMeasure: () => void;
};

/** A thing to drag onto the plan. Pressing it without dragging puts it in the middle, which also works from the keyboard. */
function Chip({ kind, icon, name, what, fresh, plan, onAdd }: { kind: Item["kind"]; icon: ReactNode; name: string; what: string } & Pick<EditProps, "fresh" | "plan" | "onAdd">) {
  const drag = useRef<{ item: Item; x: number; y: number; moved: boolean } | null>(null);
  const suppress = useRef(false);
  const onDown = (event: PointerEvent<HTMLButtonElement>) => {
    const item = fresh(kind);
    if (!item) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    suppress.current = false;
    drag.current = { item, x: event.clientX, y: event.clientY, moved: false };
  };
  const onMove = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(event.clientX - d.x, event.clientY - d.y) > 6) d.moved = true;
    if (d.moved) plan.current?.drag(d.item, event.clientX, event.clientY);
  };
  const onUp = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    // The click that follows a drag is not a press.
    suppress.current = true;
    const place = plan.current?.drop() ?? null;
    if (place && event.type === "pointerup") onAdd(d.item, place);
  };
  return (
    <button type="button" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onClick={() => { if (suppress.current) { suppress.current = false; return; } const item = fresh(kind); if (item) onAdd(item, null); }}
      className="flex-1 cursor-grab touch-none rounded-xl bg-white/7 px-3 py-3 text-left shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] transition-colors select-none hover:bg-white/12 active:cursor-grabbing [&_svg]:size-5">
      {icon}<span className="mt-2 block text-sm font-medium">{name}</span><span className="block text-[0.8125rem] leading-snug text-muted">{what}</span>
    </button>
  );
}

function Switch({ name, on, onChange }: { name: string; on: boolean; onChange: () => void }) {
  return (
    <li><button type="button" role="switch" aria-checked={!on} onClick={onChange} className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/5">
      <span className={cn("min-w-0 truncate", on && "text-alert-text")}>{name}</span>
      <span className="flex shrink-0 items-center gap-2 text-[0.8125rem] text-muted">{on ? "closed" : "open"}<span aria-hidden className={cn("flex h-5 w-9 rounded-full p-0.5 transition-colors", on ? "bg-alert/70" : "justify-end bg-green/60")}><span className="size-4 rounded-full bg-ink" /></span></span>
    </button></li>
  );
}

export function EditPanel(props: EditProps) {
  const { venue, draft, corridors, selection, plan, changed, canUndo, message, fresh, onAdd, onSelect, onSign, onLandmark, onRemove, onToggle, onUndo, onReset, onMeasure } = props;
  const nameId = useId();
  const inspector = useRef<HTMLDivElement>(null);
  const sign = selection?.kind === "sign" ? draft.signs.find((s) => s.id === selection.id) : undefined;
  const landmark = selection?.kind === "landmark" ? draft.landmarks.find((l) => l.id === selection.id) : undefined;
  const chosen = sign ?? landmark;
  useEffect(() => { if (chosen?.id) inspector.current?.scrollIntoView({ block: "nearest" }); }, [chosen?.id]);
  const spots = venue.graph.nodes.filter((n) => n.kind === "junction");
  const spot = chosen && spots.find((n) => n.x === chosen.x && n.y === chosen.y);
  const stand = chosen && (
    <Select label="Stands at" value={spot?.id ?? ""} options={[...(spot ? [] : [{ value: "", name: `Free position (${formatNumber(chosen.x, 1)}, ${formatNumber(chosen.y, 1)})` }]), ...spots.map((n) => ({ value: n.id, name: n.label }))]}
      onChange={(id) => { const n = spots.find((s) => s.id === id); if (n) (sign ? onSign : onLandmark)(chosen.id, { x: n.x, y: n.y }); }} />
  );
  const added = [...draft.signs.map((s) => ({ kind: "sign" as const, id: s.id, name: s.label })), ...draft.landmarks.map((l) => ({ kind: "landmark" as const, id: l.id, name: l.name }))];
  return (
    <div className="space-y-5">
      <div>
        <div className="flex gap-2.5">
          <Chip kind="sign" icon={<Signpost className="text-green" aria-hidden />} name="Sign" what="points to an exit" {...{ fresh, plan, onAdd }} />
          <Chip kind="landmark" icon={<LandmarkIcon className="text-elderly" aria-hidden />} name="Landmark" what="is recognised again" {...{ fresh, plan, onAdd }} />
        </div>
        <p className="mt-2.5 text-sm text-muted">Drag one onto the plan. Near a junction it snaps into place. A new one starts the run again.</p>
      </div>

      {chosen && (
        <div ref={inspector} className="space-y-3 rounded-xl bg-white/5 p-4">
          <div className="flex items-center justify-between gap-2"><h3 className="min-w-0 truncate text-sm font-medium">{sign ? sign.label : landmark!.name}</h3><Button variant="ghost" size="icon" className="-my-2 -mr-2" aria-label="Remove from the plan" title="Remove (Del)" onClick={() => onRemove(chosen.id)}><Trash2 /></Button></div>
          {sign && (
            <>
              <Select label="Points to" value={sign.target_exit_id} options={venue.exits.map((e) => ({ value: e.id, name: e.label }))} onChange={(id) => onSign(sign.id, { target_exit_id: id, label: venue.exits.find((e) => e.id === id)!.label })} />
              {stand}
              <Slider label="Faces" value={sign.angle_deg % 360} min={0} max={355} step={5} format={(v) => `${v}° ${facing(v)}`} onChange={(angle_deg) => onSign(sign.id, { angle_deg }, "angle")} />
              <Slider label="Legible from" value={sign.range_m} min={5} max={40} step={1} format={(v) => `${v} m`} onChange={(range_m) => onSign(sign.id, { range_m }, "range")} />
            </>
          )}
          {landmark && (
            <>
              <div className="text-sm"><label htmlFor={nameId}>Name</label><Input id={nameId} value={landmark.name} maxLength={40} onChange={(e) => onLandmark(landmark.id, { name: e.target.value }, "name")} className="mt-1 h-10 text-sm" /></div>
              {stand}
              <Slider label="Stands out" tone="var(--color-elderly)" value={landmark.visual_salience} min={0.1} max={1} step={0.05} format={(v) => formatNumber(v, 2)} onChange={(visual_salience) => onLandmark(landmark.id, { visual_salience }, "visual")} />
              <Slider label="Sits where routes meet" tone="var(--color-elderly)" value={landmark.structural_salience} min={0.1} max={1} step={0.05} format={(v) => formatNumber(v, 2)} onChange={(structural_salience) => onLandmark(landmark.id, { structural_salience }, "structural")} />
            </>
          )}
        </div>
      )}

      {added.length > 0 && (
        <section>
          <h3 className="text-sm font-medium text-muted">Added</h3>
          <ul className="-mx-3 mt-1">{added.map((a) => <li key={a.id}><button type="button" aria-pressed={chosen?.id === a.id} onClick={() => onSelect({ kind: a.kind, id: a.id })} className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm [&_svg]:size-4", chosen?.id === a.id ? "bg-white/8" : "hover:bg-white/5")}>{a.kind === "sign" ? <Signpost className="text-green" aria-hidden /> : <LandmarkIcon className="text-elderly" aria-hidden />}<span className="truncate">{a.name || "Without a name"}</span></button></li>)}</ul>
        </section>
      )}

      <section>
        <h3 className="text-sm font-medium text-muted">Open and closed</h3>
        <p className="mt-1 text-sm text-muted">Works while the crowd is moving. Nobody is told.</p>
        {message && <p role="alert" className="mt-2 rounded-xl bg-alert/15 px-3 py-2 text-sm text-alert-text">{message}</p>}
        <ul className="-mx-3 mt-1">
          {venue.exits.map((e) => <Switch key={e.id} name={e.label} on={draft.blocked.includes(e.id)} onChange={() => onToggle("exit", e.id)} />)}
          {corridors.map((c) => <Switch key={c.id} name={c.label} on={draft.barred.includes(c.id)} onChange={() => onToggle("corridor", c.id)} />)}
        </ul>
      </section>

      <div className="border-t pt-4"><Button size="sm" className="mb-2 h-10 w-full" onClick={onMeasure}><FlaskConical aria-hidden />Measure this plan</Button><div className="flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" disabled={!canUndo} onClick={onUndo}><Undo2 aria-hidden />Undo</Button>
        <Button variant="outline" size="sm" className="flex-1" disabled={!changed} onClick={onReset}><RotateCcw aria-hidden />As it was</Button>
      </div></div>
    </div>
  );
}
