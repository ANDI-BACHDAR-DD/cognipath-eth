"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight, Eye, FlaskConical, ListTree, Rows3 } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { LazyFloorplan } from "@/components/plan/lazy-floorplan";
import type { Editing, Inset, Item, Layers, Live, PlanHandle, PlanRun, Report, RouteView, Selection } from "@/components/plan/types";
import { SignOut } from "@/components/sign-out";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { prepare } from "@/lib/benchmark/model";
import { corridorsOf, cutOff } from "@/lib/closures";
import type { Experiment, Setup } from "@/lib/experiment/types";
import { createRouter } from "@/lib/routes";
import { Simulation } from "@/lib/sim/engine";
import type { Studio as StudioData } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { bearing, distance } from "@/lib/venue/geometry";
import { SHORT_NAMES, SLUGS } from "@/lib/venue/names";
import { createPlacer, type Place } from "@/lib/venue/place";
import { VENUES, type Landmark, type Point, type Sign, type VenueCode } from "@/lib/venue/types";
import { MOST_LANDMARKS, MOST_SIGNS, useDraft } from "./draft";
import { EditPanel } from "./edit-panel";
import { useExperiments } from "./experiments";
import { LayersMenu } from "./layers-menu";
import { Metrics } from "./metrics";
import { SPRING } from "./motion";
import { PersonCard } from "./person-card";
import { PlanPanel } from "./plan-panel";
import { Playback, type Speed } from "./playback";
import { RoutesPanel } from "./routes-panel";
import { elderlyOf, RunsPanel, type Population } from "./runs-panel";
import { Timeline } from "./timeline";

/** The charts are only fetched when someone wants to compare. */
const CompareDrawer = dynamic(() => import("./compare-drawer"), { ssr: false });

const WIDE = "(min-width: 64rem)";
const useWide = () => useSyncExternalStore((change) => { const m = window.matchMedia(WIDE); m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, () => window.matchMedia(WIDE).matches, () => true);
const venueOptions = VENUES.map((value) => ({ value, name: SHORT_NAMES[value] }));

const MODES = [{ value: "crowd", name: "Crowd" }, { value: "edit", name: "Edit" }, { value: "routes", name: "Routes" }] as const;
type Mode = (typeof MODES)[number]["value"];
/** A pair of places for each building where the two routes differ. */
const FIRST_ROUTE: Record<VenueCode, [from: string, to: string]> = { ZRH_HB: ["halle-loewenstrasse", "x-landesmuseum"], YIA_TERM: ["north-4", "x-door-2"] };

export function Studio({ data, saved }: { data: StudioData; saved: Experiment[] | null }) {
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
  const [tab, setTab] = useState<Mode | "results" | "plan">("crowd");
  const [mode, setMode] = useState<Mode>("crowd");

  const run = runs.find((r) => r.id === runId) ?? runs[0]!;
  const { draft, change, undo, reset, changed, canUndo, load } = useDraft(run);
  const [message, setMessage] = useState<string | null>(null);
  const corridors = useMemo(() => corridorsOf(venue), [venue]);
  const [population, setPopulation] = useState<Population>({ agents: run.agents, commuter: run.commuter, tourist: run.tourist, seed: 1 });
  // Building a crowd takes a tenth of a second, so it waits until the slider rests.
  const { signs, landmarks, blocked, barred } = draft;
  const [settled, setSettled] = useState({ ...population, signs, landmarks });
  useEffect(() => { const wait = setTimeout(() => setSettled({ ...population, signs, landmarks }), 180); return () => clearTimeout(wait); }, [population, signs, landmarks]);
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>("1");
  const [follow, setFollow] = useState<number | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const simulation = useMemo(() => {
    void round;
    const { widthMeters: width_meters, heightMeters: height_meters, ...plan } = venue;
    return new Simulation({ ...plan, landmarks: [...plan.landmarks, ...settled.landmarks], width_meters, height_meters }, { agents: settled.agents, mix: { commuter: settled.commuter, tourist: settled.tourist, elderly: elderlyOf(settled) }, signs: settled.signs, blocked: [], seed: settled.seed });
  }, [venue, settled, round]);
  const live = useMemo<Live>(() => ({ simulation, playing, speed: Number(speed), follow, onReport: setReport, onFollow: (person) => { setFollow(person); if (person !== null) { setSelection(null); setRight(true); setTab("plan"); setSheet(true); } }, onDone: () => setPlaying(false) }), [simulation, playing, speed, follow]);
  // The graph model was run for one population only. For another, there is nothing to compare with.
  const same = !changed && settled.agents === run.agents && settled.commuter === run.commuter && settled.tourist === run.tourist;
  const graph = same ? run.metrics : null;
  const planRun = useMemo<PlanRun>(() => ({ signs, landmarks, blocked, barred, ...(changed ? {} : { edgePeaks: run.metrics.edge_peaks }) }), [signs, landmarks, blocked, barred, changed, run]);

  // ------------------------------------------------------------------------------------------------------------ changing the plan
  const plan = useRef<PlanHandle>(null);
  const at = wide ? mode : MODES.some((m) => m.value === tab) ? mode : "crowd";
  const placer = useMemo(() => createPlacer({ ...venue, width_meters: venue.widthMeters, height_meters: venue.heightMeters }), [venue]);
  const editSign = (id: string, edit: Partial<Sign>, about?: string) => change((d) => ({ ...d, signs: d.signs.map((s) => (s.id === id ? { ...s, ...edit } : s)) }), about ? `${id} ${about}` : null);
  const editLandmark = (id: string, edit: Partial<Landmark>, about?: string) => change((d) => ({ ...d, landmarks: d.landmarks.map((l) => (l.id === id ? { ...l, ...edit } : l)) }), about ? `${id} ${about}` : null);
  const remove = (id: string) => { change((d) => ({ ...d, signs: d.signs.filter((s) => s.id !== id), landmarks: d.landmarks.filter((l) => l.id !== id) })); setSelection(null); };
  const ways = useMemo(() => prepare(venue, { added_signs: [], blocked_exits: blocked }), [venue, blocked]);
  /** Points a new sign to the open exit with the shortest walk, and turns its face to the people who come from the other side. */
  const aim = (item: Item, p: Point): Item => {
    if (item.kind === "landmark") return item;
    const near = ways.nodes.reduce((b, n, k) => (n.kind === "junction" && distance(n, p) < distance(ways.nodes[b]!, p) ? k : b), ways.nodes.findIndex((n) => n.kind === "junction"));
    const goal = ways.openExits.reduce((b, e) => (ways.toExit.get(e)![near]! < ways.toExit.get(b)![near]! ? e : b));
    const next = ways.links[near]!.reduce((b, l) => (l.length + ways.toExit.get(goal)![l.to]! < b.length + ways.toExit.get(goal)![b.to]! ? l : b)).to;
    const exit = ways.exits.get(goal)!;
    return { kind: "sign", item: { ...item.item, target_exit_id: exit.id, label: exit.label, angle_deg: (Math.round(bearing(ways.nodes[next]!, p) / 15) * 15 + 360) % 360 } };
  };
  const editing: Editing | undefined = at !== "edit" ? undefined : {
    place: placer, aim,
    onMove: (id, { x, y }) => { if (signs.some((s) => s.id === id)) editSign(id, { x, y }); else editLandmark(id, { x, y }); setSelection({ kind: signs.some((s) => s.id === id) ? "sign" : "landmark", id }); },
    onTurn: (id, angle_deg) => editSign(id, { angle_deg }), onRemove: remove,
  };
  const fresh = (kind: Item["kind"]): Item | null => {
    if (kind === "sign" ? venue.signage.length + signs.length >= MOST_SIGNS : landmarks.length >= MOST_LANDMARKS) { setMessage("The plan is full. Remove something first."); return null; }
    const id = `new-${1 + Math.max(0, ...[...signs, ...landmarks].map((i) => Number(/^new-(\d+)$/.exec(i.id)?.[1] ?? 0)))}`;
    if (kind === "landmark") return { kind, item: { id, name: "New landmark", x: 0, y: 0, visual_salience: 0.8, structural_salience: 0.6 } };
    const middle = plan.current?.middle() ?? venue.graph.nodes[0]!;
    return aim({ kind, item: { id, label: "", target_exit_id: "", x: 0, y: 0, angle_deg: 0, range_m: 20 } }, middle);
  };
  const add = (item: Item, dropped: Place | null) => {
    // Without a drop it goes to the junction nearest to the middle of the view that is still free.
    const middle = plan.current?.middle() ?? venue.graph.nodes[0]!;
    const taken = [...signs, ...landmarks];
    const free = venue.graph.nodes.filter((n) => n.kind === "junction" && !taken.some((t) => distance(t, n) < 1)).sort((a, b) => distance(a, middle) - distance(b, middle))[0] ?? venue.graph.nodes[0]!;
    const { x, y } = dropped ?? free;
    const put = aim(item, { x, y });
    if (put.kind === "sign") change((d) => ({ ...d, signs: [...d.signs, { ...put.item, x, y }] }));
    else change((d) => ({ ...d, landmarks: [...d.landmarks, { ...put.item, x, y }] }));
    setSelection({ kind: item.kind, id: item.item.id });
    setFollow(null);
    setMessage(null);
  };
  const toggle = (kind: "exit" | "corridor", id: string) => {
    const flip = (list: string[]) => (list.includes(id) ? list.filter((o) => o !== id) : [...list, id]);
    const next = kind === "exit" ? { blocked: flip(blocked), barred } : { blocked, barred: flip(barred) };
    const locked = cutOff(venue, next.blocked, corridors.filter((c) => next.barred.includes(c.id)));
    if (locked.length) { setMessage(`Not possible: people would be locked in${locked.length < 4 ? ` (${locked.join(", ")})` : ""}. Escalators do not count as a way out for everyone.`); return; }
    setMessage(null);
    change((d) => ({ ...d, ...next }));
  };

  // ---------------------------------------------------------------------------------------------------------------- experiments
  const experiments = useExperiments(venue, runs, saved);
  const [comparing, setComparing] = useState<"never" | "open" | "closed">("never");
  const [versus, setVersus] = useState({ a: runs[0]!.id, b: (runs[1] ?? runs[0]!).id });
  const setup: Setup = { agents: population.agents, commuter: population.commuter, tourist: population.tourist, elderly: elderlyOf(population), signs, landmarks, blocked, barred };
  const count = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : "");
  const shut = [...venue.exits.filter((e) => blocked.includes(e.id)), ...corridors.filter((c) => barred.includes(c.id))].map((w) => w.label);
  const suggested = changed ? [count(signs.length, "added sign"), count(landmarks.length, "added landmark"), shut.length > 2 ? `${shut.length} ways closed` : shut.length ? `${shut.join(" and ")} closed` : ""].filter(Boolean).join(", ") || "No added signs" : run.name;
  const showExperiment = (e: Experiment) => {
    setRunId(runs[0]!.id);
    load({ signs: e.signs, landmarks: e.landmarks, blocked: e.blocked, barred: e.barred });
    setPopulation({ agents: e.agents, commuter: e.commuter, tourist: e.tourist, seed: e.metrics.replicas[0]?.seed ?? 1 });
    setSelection(null); setFollow(null); setMessage(null); setPlaying(false); setComparing("closed");
  };

  // --------------------------------------------------------------------------------------------------------------------- routes
  const [[from, to], setRoute] = useState(FIRST_ROUTE[venue.code]);
  const [picking, setPicking] = useState<string | null>(null);
  const [example, setExample] = useState(0);
  const compare = useMemo(() => createRouter({ ...venue, landmarks: [...venue.landmarks, ...landmarks], signage: [...venue.signage, ...signs] }, blocked, corridors.filter((c) => barred.includes(c.id))).compare, [venue, landmarks, signs, blocked, barred, corridors]);
  const pair = useMemo(() => (picking ? null : compare(from, to)), [compare, from, to, picking]);
  const routes = useMemo<RouteView | undefined>(() => (at !== "routes" ? undefined : { pair, from: picking ?? from, to: picking ? "" : to, onPick: (node) => { if (picking) { if (node !== picking) setRoute([picking, node]); setPicking(null); } else setPicking(node); } }), [at, pair, from, to, picking]);
  const nextExample = () => {
    const nodes = venue.graph.nodes;
    const list = nodes.flatMap((a) => nodes.map((b) => ({ a: a.id, b: b.id, pair: a.kind === "exit" ? null : compare(a.id, b.id) }))).filter((o) => o.pair && !o.pair.same)
      .map((o) => ({ ...o, gain: o.pair!.shortest.slots - o.pair!.simplest.slots })).sort((a, b) => b.gain - a.gain).slice(0, 12);
    const chosen = list[example % Math.max(1, list.length)];
    if (chosen) { setPicking(null); setRoute([chosen.a, chosen.b]); setExample(example + 1); }
  };

  const inset = useMemo<Inset>(() => (wide ? { top: 96, bottom: 172, left: left ? 344 : 40, right: right ? 344 : 40 } : { top: 92, bottom: sheet ? window.innerHeight * 0.5 + 36 : 176, left: 22, right: 22 }), [wide, left, right, sheet]);

  const restart = () => { setRound((n) => n + 1); setFollow(null); };
  const play = () => { if (simulation.done) { restart(); setPlaying(true); } else setPlaying(!playing); };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "z" && !(event.target as HTMLElement).closest("input:not([type=range])")) { event.preventDefault(); undo(); return; }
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
    const next = runs.find((r) => r.id === id)!;
    setRunId(id);
    reset(next);
    setFollow(null);
    setMessage(null);
    // What was added to the other scenario cannot stay selected.
    if (selection && (selection.kind === "sign" || selection.kind === "landmark") && ![...venue.signage, ...venue.landmarks, ...next.signs].some((s) => s.id === selection.id)) setSelection(null);
  };
  const choose = (next: Selection | null) => {
    setSelection(next);
    setMessage(null);
    if (!next) return;
    // What was added is changed in the panel on the left, everything else is read on the right.
    const mine = [...signs, ...landmarks].some((i) => i.id === next.id);
    if (mine && at === "edit") { setLeft(true); setSheet(true); }
    else if (wide) setRight(true);
    else if (at !== "edit") { setTab("plan"); setSheet(true); }
  };
  const goToMode = (next: Mode) => { setMode(next); setMessage(null); setPicking(null); if (next !== "crowd") setFollow(null); };
  const goTo = (code: VenueCode) => {
    if (code === target) return;
    setTarget(code);
    startSwitch(() => router.push(`/dashboard?venue=${SLUGS[code]}`));
  };

  const runsPanel = <RunsPanel runs={runs} run={run} changed={changed} onRun={chooseRun} population={population} onPopulation={(p) => { setPopulation(p); setFollow(null); }} />;
  const modePanel = mode === "crowd" ? runsPanel : mode === "edit" ? (
    <EditPanel venue={venue} draft={draft} corridors={corridors} selection={selection} plan={plan} changed={changed} canUndo={canUndo} message={message} fresh={fresh} onAdd={add} onSelect={choose}
      onSign={editSign} onLandmark={editLandmark} onRemove={remove} onToggle={toggle} onUndo={undo} onReset={() => { reset(run); setMessage(null); }} onMeasure={() => setComparing("open")} />
  ) : <RoutesPanel venue={venue} from={from} to={to} pair={pair} onChange={(a, b) => { setPicking(null); setRoute([a, b]); }} onExample={nextExample} />;
  const person = follow === null ? null : (report?.portrait ?? null);
  const planPanel = person ? <PersonCard person={person} onClose={() => setFollow(null)} /> : (
    <div className="space-y-5">
      <Button variant="outline" size="sm" className="w-full" onClick={followSomeone}><Eye aria-hidden />See through someone’s eyes</Button>
      <PlanPanel venue={venue} draft={draft} corridors={corridors} report={report} selection={selection} message={message} onSelect={choose} onToggle={toggle} />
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
        <LazyFloorplan venue={venue} run={planRun} layers={layers} inset={inset} selection={selection} onSelect={choose} live={live} corridors={corridors} routes={routes} editing={editing} handle={plan} label={`Plan of ${venue.name}`} />
      </div>

      <header className="glass absolute inset-x-3 top-3 z-20 flex h-14 items-center gap-2 rounded-2xl px-3 lg:inset-x-5 lg:top-5 lg:gap-4 lg:px-4">
        <Logo short />
        <Segments label="Building" value={target} options={venueOptions} onChange={goTo} className="mx-auto max-sm:[&_button]:px-2.5 lg:absolute lg:left-1/2 lg:-translate-x-1/2" />
        <div className="flex items-center lg:ml-auto">
          <Button variant="ghost" size="sm" className="max-sm:hidden" onClick={() => setComparing("open")}><FlaskConical aria-hidden />Experiments{experiments.running && <span className="num text-flow">{experiments.running.done}/{experiments.running.total}</span>}</Button>
          <LayersMenu layers={layers} onChange={setLayers} />
          {data.builtIn ? <span className="mx-2 hidden text-sm text-elderly xl:block" title="The database did not answer. The plans and benchmarks shown are the ones that ship with the app.">Built-in copy</span> : <span className="mx-2 hidden max-w-40 truncate text-sm text-muted xl:block">{data.name}</span>}
          <SignOut />
        </div>
      </header>

      {wide ? (
        <>
          <Drawer side="left" title="Scenario" part={mode} head={<Segments label="What to do" value={mode} options={MODES} onChange={goToMode} className="flex-1" />} open={left} onOpen={setLeft}>{modePanel}</Drawer>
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
            <Segments label="Panel" value={tab} onChange={(t) => { setTab(t); setSheet(true); const next = MODES.find((m) => m.value === t); if (next) goToMode(next.value); }} options={[...MODES, { value: "results", name: "Results" }, { value: "plan", name: "Plan" }]} className="min-w-0 flex-1 [&_button]:px-1 [&_button]:text-[0.8125rem]" />
            <Button variant="ghost" size="icon" aria-expanded={sheet} aria-label={sheet ? "Fold the panel" : "Unfold the panel"} onClick={() => setSheet(!sheet)}><ChevronDown className={cn("transition-transform", !sheet && "rotate-180")} /></Button>
          </div>
          <div key={tab} className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-6" inert={!sheet}>
            {tab === "results" ? <div className="space-y-6">{metrics}{timeline}<Button variant="outline" size="sm" className="w-full" onClick={() => setComparing("open")}><FlaskConical aria-hidden />Compare experiments</Button></div> : tab === "plan" ? planPanel : modePanel}
          </div>
        </motion.section>
      )}
      {comparing !== "never" && <CompareDrawer open={comparing === "open"} onOpen={(open) => setComparing(open ? "open" : "closed")} venueName={venue.name} setup={setup} suggested={suggested} experiments={experiments} pair={versus} onPair={setVersus} onShow={showExperiment} />}
    </main>
  );
}

function Drawer({ side, title, head, part, open, onOpen, children }: { side: "left" | "right"; title: string; /** Takes the place of the title. */ head?: ReactNode; /** Another part starts at its top, not where the last one was scrolled to. */ part?: string; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  const isLeft = side === "left";
  const Fold = isLeft ? ChevronLeft : ChevronRight;
  const Icon = isLeft ? Rows3 : ListTree;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {open ? (
        <motion.aside key="open" aria-label={title} initial={{ opacity: 0, x: isLeft ? -40 : 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: isLeft ? -40 : 40 }} transition={SPRING}
          className={cn("glass absolute top-24 z-10 flex max-h-[calc(100dvh-17.5rem)] w-[19rem] flex-col rounded-2xl", isLeft ? "left-5" : "right-5")}>
          <div className={cn("flex shrink-0 items-center justify-between gap-2 pt-3 pr-2.5", head ? "pb-2 pl-3" : "pl-5")}>{head ?? <h2 className="text-base">{title}</h2>}<Button variant="ghost" size="icon" aria-label={`Fold ${title}`} onClick={() => onOpen(false)}><Fold /></Button></div>
          <div key={part} className="quiet-scroll min-h-0 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        </motion.aside>
      ) : (
        <motion.div key="closed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={cn("absolute top-24 z-10", isLeft ? "left-5" : "right-5")}>
          <Button variant="ghost" className="glass rounded-2xl px-4 text-sm" onClick={() => onOpen(true)}><Icon aria-hidden />{title}</Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
