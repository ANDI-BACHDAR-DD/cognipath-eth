"use client";

import { Check, Layers as LayersIcon } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import type { Layers } from "@/components/plan/types";
import { densityColor } from "@/lib/los";
import { cn } from "@/lib/utils";

const NAMES: readonly { key: keyof Layers; name: string; what: string }[] = [
  { key: "agents", name: "People", what: "coral when they are lost" },
  { key: "gaze", name: "Gaze", what: "of those who look around" },
  { key: "heat", name: "Density", what: "as a heatmap" },
  { key: "signage", name: "Signs", what: "and where they can be read" },
  { key: "graph", name: "Paths", what: "with peaks of the graph model" },
  { key: "landmarks", name: "Landmarks", what: "sized by salience" },
  { key: "labels", name: "Names", what: "and the scale" },
  { key: "grid", name: "Grid", what: "of 5 and 25 metres" },
];
const LEGEND = `linear-gradient(to right, ${[0, 1, 1.75, 2.5, 3.25, 4, 5].map((d) => `${densityColor(d)} ${d * 20}%`).join(", ")})`;

export function LayersMenu({ layers, onChange }: { layers: Layers; onChange: (layers: Layers) => void }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild><Button variant="ghost" size="sm"><LayersIcon aria-hidden /><span className="max-md:sr-only">Layers</span></Button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={12} collisionPadding={12} aria-label="Layers" className="glass-solid z-30 w-72 rounded-2xl p-2 outline-none">
          {NAMES.map(({ key, name, what }) => (
            <button key={key} type="button" role="switch" aria-checked={layers[key]} onClick={() => onChange({ ...layers, [key]: !layers[key] })} className="flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-white/6">
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border", layers[key] ? "border-flow bg-flow text-obsidian" : "border-edge")}>{layers[key] && <Check className="size-3.5" strokeWidth={3} aria-hidden />}</span>
              <span className="text-sm"><span className="font-medium">{name}</span> <span className="text-muted">{what}</span></span>
            </button>
          ))}
          <div className="mt-2 border-t px-3 pt-3 pb-2">
            <p className="text-[0.8125rem] text-muted">People per m²</p>
            <div className="mt-2 h-2 rounded-full" style={{ background: LEGEND }} aria-hidden />
            <div className="num mt-1 flex justify-between text-[0.6875rem] text-muted"><span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
