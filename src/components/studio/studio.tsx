"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight, Eye, ListTree, Rows3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { LazyFloorplan } from "@/components/plan/lazy-floorplan";
import type { Inset, Layers, Live, PlanRun, Report, Selection } from "@/components/plan/types";
import { SignOut } from "@/components/sign-out";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { Simulation } from "@/lib/sim/engine";
import type { Studio as StudioData } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { SHORT_NAMES, SLUGS } from "@/lib/venue/names";
import { VENUES, type VenueCode } from "@/lib/venue/types";
import { LayersMenu } from "./layers-menu";
import { Metrics } from "./metrics";
import { SPRING } from "./motion";
import { PersonCard } from "./person-card";
import { PlanPanel } from "./plan-panel";
import { Playback, type Speed } from "./playback";
import { elderlyOf, RunsPanel, type Population } from "./runs-panel";
import { Timeline } from "./timeline";

const WIDE = "(min-width: 64rem)";
const useWide = () => useSyncExternalStore((change) => { const m = window.matchMedia(WIDE); m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, () => window.matchMedia(WIDE).matches, () => true);
const venueOptions = VENUES.map((value) => ({ value, name: SHORT_NAMES[value] }));

export function Studio({ data }: { data: StudioData }) {
  const { venue, runs } = data;
  const router = useRouter();
  const wide = useWide();
  const [switching, startSwitch] = useTransition();
  const [target, setTarget] = useState<VenueCode>(venue.code);
  const [runId, setRunId] = useState(runs[0]!.id);
  const [layers, setLayers] = useState<Layers>({ agents: true, gaze: true, heat: true, signage: true, graph: false, landmarks: true, labels: true, grid: true });
  const [selection, setSelection] = useState<Selection | null>(null);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [sheet, setSheet] = useState(true);
  const [tab, setTab] = useState<"runs" | "results" | "plan">("runs");

  const run = runs.find((r) => r.id === runId) ?? runs[0]!;
  const [population, setPopulation] = useState<Population>({ agents: run.agents, commuter: run.commuter, tourist: run.tourist, seed: 1 });
  // Building a crowd takes a tenth of a second, so it waits until the slider rests.
  const [settled, setSettled] = useState(population);
  useEffect(() => { const wait = setTimeout(() => setSettled(population), 180); return () => clearTimeout(wait); }, [population]);
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>("1");
  const [follow, setFollow] = useState<number | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const simulation = useMemo(() => {
    void round;
    const { widthMeters: width_meters, heightMeters: height_meters, ...plan } = venue;
    return new Simulation({ ...plan, width_meters, height_meters }, { agents: settled.agents, mix: { commuter: settled.commuter, tourist: settled.tourist, elderly: elderlyOf(settled) }, signs: run.signs, blocked: run.blocked, seed: settled.seed });
  }, [venue, run, settled, round]);
  const live = useMemo<Live>(() => ({ simulation, playing, speed: Number(speed), follow, onReport: setReport, onFollow: (person) => { setFollow(person); if (person !== null) { setSelection(null); setRight(true); setTab("plan"); setSheet(true); } }, onDone: () => setPlaying(false) }), [simulation, playing, speed, follow]);
  // The graph model was run for one population only. For another, there is nothing to compare with.
  const same = settled.agents === run.agents && settled.commuter === run.commuter && settled.tourist === run.tourist;
  const graph = same ? run.metrics : null;
  const planRun = useMemo<PlanRun>(() => ({ signs: run.signs, blocked: run.blocked, edgePeaks: run.metrics.edge_peaks }), [run]);
  const inset = useMemo<Inset>(() => (wide ? { top: 96, bottom: 172, left: left ? 344 : 40, right: right ? 344 : 40 } : { top: 92, bottom: sheet ? window.innerHeight * 0.5 + 36 : 176, left: 22, right: 22 }), [wide, left, right, sheet]);

  const restart = () => { setRound((n) => n + 1); setFollow(null); };
  const play = () => { if (simulation.done) { restart(); setPlaying(true); } else setPlaying(!playing); };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.code !== "Space" || (event.target as HTMLElement).closest("button, input, a, summary, [role=slider]")) return;
      event.preventDefault();
      play();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const followSomeone = () => {
    // Someone who is still inside, and for whom the signs matter.
    const inside = Array.from({ length: simulation.count }, (_, i) => i).filter((i) => simulation.present[i]);
    const visitors = inside.filter((i) => simulation.kind[i] === 1);
    const pool = visitors.length ? visitors : inside;
    if (pool.length) live.onFollow?.(pool[Math.floor(Math.random() * pool.length)]!);
  };

  const chooseRun = (id: string) => {
    setRunId(id);
    setFollow(null);
    // A sign that only exists in the other run cannot stay selected.
    const signs = runs.find((r) => r.id === id)!.signs;
    if (selection?.kind === "sign" && ![...venue.signage, ...signs].some((s) => s.id === selection.id)) setSelection(null);
  };
  const choose = (next: Selection | null) => {
    setSelection(next);
    if (next) { if (wide) setRight(true); else { setTab("plan"); setSheet(true); } }
  };
  const goTo = (code: VenueCode) => {
    if (code === target) return;
    setTarget(code);
    startSwitch(() => router.push(`/dashboard?venue=${SLUGS[code]}`));
  };

  const runsPanel = <RunsPanel runs={runs} run={run} onRun={chooseRun} population={population} onPopulation={(p) => { setPopulation(p); setFollow(null); }} />;
  const person = follow === null ? null : (report?.portrait ?? null);
  const planPanel = person ? <PersonCard person={person} onClose={() => setFollow(null)} /> : (
    <div className="space-y-5">
      <Button variant="outline" size="sm" className="w-full" onClick={followSomeone}><Eye aria-hidden />See through someone’s eyes</Button>
      <PlanPanel venue={venue} run={run} report={report} selection={selection} onSelect={choose} />
    </div>
  );
  const telemetry = report?.telemetry ?? null;
  const playback = <Playback time={telemetry?.time ?? 0} playing={playing} done={telemetry?.done ?? false} speed={speed} onPlay={play} onReset={restart} onSpeed={setSpeed} />;
  const metrics = telemetry && <Metrics now={telemetry} graph={graph} />;
  const timeline = <Timeline live={report?.series ?? []} graph={graph?.density_timeseries ?? null} />;

  return (
    <main className="fixed inset-0 overflow-hidden">
      <h1 className="sr-only">{venue.name}</h1>
      <div className={cn("absolute inset-0 transition-opacity duration-300", switching && "opacity-35")}>
        <LazyFloorplan venue={venue} run={planRun} layers={layers} inset={inset} selection={selection} onSelect={choose} live={live} label={`Plan of ${venue.name}`} />
      </div>

      <header className="glass absolute inset-x-3 top-3 z-20 flex h-14 items-center gap-2 rounded-2xl px-3 lg:inset-x-5 lg:top-5 lg:gap-4 lg:px-4">
        <Logo short />
        <Segments label="Building" value={target} options={venueOptions} onChange={goTo} className="mx-auto max-sm:[&_button]:px-2.5 lg:absolute lg:left-1/2 lg:-translate-x-1/2" />
        <div className="flex items-center lg:ml-auto">
          <LayersMenu layers={layers} onChange={setLayers} />
          {data.builtIn ? <span className="mx-2 hidden text-sm text-elderly xl:block" title="The database did not answer. The plans and benchmarks shown are the ones that ship with the app.">Built-in copy</span> : <span className="mx-2 hidden max-w-40 truncate text-sm text-muted xl:block">{data.name}</span>}
          <SignOut />
        </div>
      </header>

      {wide ? (
        <>
          <Drawer side="left" title="Scenario" open={left} onOpen={setLeft}>{runsPanel}</Drawer>
          <Drawer side="right" title={person ? "Through their eyes" : "On the plan"} open={right} onOpen={setRight}>{planPanel}</Drawer>
          <section aria-label="Results" className="glass absolute bottom-5 left-1/2 z-10 flex max-w-[calc(100%-2.5rem)] -translate-x-1/2 items-center gap-7 rounded-2xl px-5 py-4">
            {playback}
            <span className="h-14 w-px bg-white/10" aria-hidden />
            {metrics}
            <div className="hidden 2xl:block">{timeline}</div>
          </section>
        </>
      ) : (
        <motion.section aria-label="Panels" initial={false} animate={{ height: sheet ? "50dvh" : "8.25rem" }} transition={SPRING} className="glass absolute inset-x-3 bottom-3 z-10 flex flex-col overflow-hidden rounded-2xl">
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3">{playback}{telemetry && <p className="num text-right text-sm text-muted"><span className="text-xl text-ink">{Math.round(telemetry.outPct)}%</span><br />out</p>}</div>
          <div className="flex shrink-0 items-center gap-2 p-2.5">
            <Segments label="Panel" value={tab} onChange={(t) => { setTab(t); setSheet(true); }} options={[{ value: "runs", name: "Scenario" }, { value: "results", name: "Results" }, { value: "plan", name: "Plan" }]} className="flex-1" />
            <Button variant="ghost" size="icon" aria-expanded={sheet} aria-label={sheet ? "Fold the panel" : "Unfold the panel"} onClick={() => setSheet(!sheet)}><ChevronDown className={cn("transition-transform", !sheet && "rotate-180")} /></Button>
          </div>
          <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-6" inert={!sheet}>
            {tab === "runs" ? runsPanel : tab === "plan" ? planPanel : <div className="space-y-6">{metrics}{timeline}</div>}
          </div>
        </motion.section>
      )}
    </main>
  );
}

function Drawer({ side, title, open, onOpen, children }: { side: "left" | "right"; title: string; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  const isLeft = side === "left";
  const Fold = isLeft ? ChevronLeft : ChevronRight;
  const Icon = isLeft ? Rows3 : ListTree;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {open ? (
        <motion.aside key="open" aria-label={title} initial={{ opacity: 0, x: isLeft ? -40 : 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: isLeft ? -40 : 40 }} transition={SPRING}
          className={cn("glass absolute top-24 z-10 flex max-h-[calc(100dvh-17.5rem)] w-[19rem] flex-col rounded-2xl", isLeft ? "left-5" : "right-5")}>
          <div className="flex shrink-0 items-center justify-between pt-3 pr-2.5 pl-5"><h2 className="text-base">{title}</h2><Button variant="ghost" size="icon" aria-label={`Fold ${title}`} onClick={() => onOpen(false)}><Fold /></Button></div>
          <div className="quiet-scroll min-h-0 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        </motion.aside>
      ) : (
        <motion.div key="closed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={cn("absolute top-24 z-10", isLeft ? "left-5" : "right-5")}>
          <Button variant="ghost" className="glass rounded-2xl px-4 text-sm" onClick={() => onOpen(true)}><Icon aria-hidden />{title}</Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
