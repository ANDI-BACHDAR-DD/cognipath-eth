"use client";

import { Check, Copy, Download, Map as MapIcon, Play, Square, Trash2, UploadCloud, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Segments } from "@/components/ui/segments";
import { toCsv, toLatex } from "@/lib/experiment/export";
import { CROWDS } from "@/lib/experiment/run";
import { arePaired, compare, type Difference } from "@/lib/experiment/stats";
import type { Experiment, Setup } from "@/lib/experiment/types";
import { cn, formatNumber } from "@/lib/utils";
import { Bars, Curves, Key } from "./compare-charts";
import type { Experiments } from "./experiments";

const SIZES = CROWDS.map((n) => ({ value: String(n), name: `${n} crowds` }));
const signed = (n: number, digits: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatNumber(Math.abs(n), digits)}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const describe = (s: Setup) => [plural(s.signs.length, "added sign"), s.landmarks.length ? plural(s.landmarks.length, "added landmark") : "", s.blocked.length + s.barred.length ? `${plural(s.blocked.length + s.barred.length, "way")} closed` : "nothing closed"].filter(Boolean).join(", ");
const people = (s: Setup) => `${formatNumber(s.agents)} people, ${s.commuter}/${s.tourist}/${s.elderly}%`;
const VERDICT = { better: ["Clearly less", "text-green"], worse: ["Clearly more", "text-alert-text"], unclear: ["Within chance", "text-muted"] } as const;

/** The three that decide, in words before figures. */
function Headline({ d, name }: { d: Difference; name: string }) {
  if (!d.diff) return <div><h4 className="text-sm text-muted">{name}</h4><p className="mt-1 text-sm">No number: not everyone got out in time.</p></div>;
  const [verdict, tone] = VERDICT[d.diff.verdict];
  return (
    <div>
      <h4 className="text-sm text-muted">{name}</h4>
      <p className="num mt-1 text-4xl font-medium">{d.diff.pct === null ? "–" : `${signed(d.diff.pct, 0)}%`}</p>
      <p className={cn("mt-1 text-sm font-medium", tone)}>{verdict}</p>
      <p className="num text-[0.8125rem] text-muted">{signed(d.diff.mean, d.digits)} {d.unit === "%" ? "points" : d.unit}, from {signed(d.diff.low, d.digits)} to {signed(d.diff.high, d.digits)}</p>
    </div>
  );
}

function Comparison({ venueName, a, b }: { venueName: string; a: Experiment; b: Experiment }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const rows = compare(a, b);
  const of = (key: Difference["key"]) => rows.find((r) => r.key === key)!;
  const samePeople = a.agents === b.agents && a.commuter === b.commuter && a.tourist === b.tourist;
  const copy = async () => {
    const done = await navigator.clipboard.writeText(toLatex(venueName, a, b)).then(() => "yes" as const, () => "failed" as const);
    setCopied(done);
    setTimeout(() => setCopied("no"), 2500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(venueName, [a, b])], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "cognipath-comparison.csv" });
    link.click();
    URL.revokeObjectURL(url);
  };
  if (a.id === b.id) return <p className="self-start rounded-xl bg-white/5 px-4 py-3 text-sm">A and B are the same experiment. Choose another one for A or B in the list.</p>;
  return (
    <div className="min-w-0 space-y-9">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h3 className="min-w-0 space-y-1 text-lg leading-snug font-medium"><span className="flex items-center gap-2.5"><Key side="a" />A: {a.name}</span><span className="flex items-center gap-2.5"><Key side="b" />B: {b.name}</span></h3>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copy}>{copied === "yes" ? <Check aria-hidden /> : <Copy aria-hidden />}{copied === "yes" ? "Copied" : copied === "failed" ? "Not allowed by the browser" : "Copy LaTeX table"}</Button>
          <Button variant="outline" size="sm" onClick={download}><Download aria-hidden />CSV</Button>
        </div>
      </div>
      {!samePeople && <p className="rounded-xl bg-elderly/12 px-4 py-3 text-sm text-[#fde08a]">These two were run with different people ({people(a)} and {people(b)}). The difference mixes the crowd with the building.</p>}
      <section aria-label="B compared with A" className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 sm:gap-x-8">
        <Headline d={of("t95")} name="Time until 95% are out" />
        <Headline d={of("wrong")} name="Wrong turns" />
        <Headline d={of("peak")} name="Peak density" />
      </section>
      <section><h4 className="mb-2 text-sm font-medium">People out over time, mean of all crowds</h4><Curves a={a} b={b} of="evacuated_pct" unit="% out" digits={0} max={100} /></section>
      <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
        <section><h4 className="mb-1 text-sm font-medium">Time until 95% are out, seconds</h4><Bars d={of("t95")} /></section>
        <section><h4 className="mb-1 text-sm font-medium">People who took a wrong turn, %</h4><Bars d={of("wrong")} /></section>
      </div>
      <section><h4 className="mb-2 text-sm font-medium">Density at the fullest place, people per m²</h4><Curves a={a} b={b} of="peak" unit=" /m²" digits={1} /></section>
      <section className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <caption className="sr-only">All measures, mean and standard deviation, with the difference between B and A</caption>
          <thead><tr className="text-left text-muted"><th scope="col" className="pb-2 font-normal">Measure</th><th scope="col" className="pb-2 text-right font-normal"><Key side="a" /> A</th><th scope="col" className="pb-2 text-right font-normal"><Key side="b" /> B</th><th scope="col" className="pb-2 text-right font-normal">B − A, 95% interval</th></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.key} className="border-t">
              <th scope="row" className="py-2 pr-3 text-left font-normal">{d.name} <span className="text-muted">{d.unit}</span></th>
              {([d.a, d.b] as const).map((s, i) => <td key={i} className="num py-2 pl-3 text-right whitespace-nowrap">{s ? <>{formatNumber(s.mean, d.digits)} <span className="text-muted">± {formatNumber(s.sd, d.digits)}</span></> : "–"}</td>)}
              <td className="num py-2 pl-3 text-right whitespace-nowrap">{d.diff ? <><span className={cn(d.diff.verdict !== "unclear" && VERDICT[d.diff.verdict][1])}>{signed(d.diff.mean, d.digits)}</span> <span className="text-muted">[{signed(d.diff.low, d.digits)}, {signed(d.diff.high, d.digits)}]</span></> : "–"}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <details className="border-t pt-4 text-sm">
        <summary className="font-medium text-muted hover:text-ink">How to read this</summary>
        <div className="mt-2 max-w-2xl space-y-2 text-muted">
          <p>{arePaired(a, b) ? "A and B were run with the same crowds: the same people in the same places. Each crowd is compared with itself (paired t)." : "A and B were run with different crowds, so their means are compared (Welch’s t)."} When the interval contains zero, the difference is within chance.</p>
          <p>The interval says how sure the simulation is of its own answer. It does not say how close the simulation is to a real evacuation. With six measures at 95% each, now and then one looks clear by accident.</p>
          <p>Whiskers and “±” are one standard deviation between crowds. Closures in an experiment stand from the first second.</p>
        </div>
      </details>
    </div>
  );
}

type Props = {
  open: boolean; onOpen: (open: boolean) => void; venueName: string; setup: Setup; suggested: string; experiments: Experiments;
  pair: { a: string; b: string }; onPair: (pair: { a: string; b: string }) => void; onShow: (experiment: Experiment) => void;
};

/** Measure the plan as it stands, and set two experiments side by side. */
export default function CompareDrawer({ open, onOpen, venueName, setup, suggested, experiments, pair, onPair, onShow }: Props) {
  const { all, running, problem, run, stop, remove, saveAgain } = experiments;
  const nameId = useId();
  const [name, setName] = useState<string | null>(null);
  const [size, setSize] = useState<string>("10");
  const title = name ?? suggested;
  // Where one of the two was deleted, another one steps in, but never the same as its partner.
  const step = (id: string, other: string) => all.find((e) => e.id === id) ?? all.find((e) => e.id !== other)!;
  const [a, b] = [step(pair.a, pair.b), step(pair.b, pair.a)];
  const start = async () => {
    const id = await run(setup, title.trim(), Number(size));
    if (id) { setName(null); onPair({ a: a.id, b: id }); }
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 data-[state=closed]:animate-[fade-out_160ms_ease-in] data-[state=open]:animate-[fade-in_200ms_ease-out]" />
        <Dialog.Content aria-describedby={undefined} className="glass-solid fixed inset-y-0 right-0 z-50 flex w-full max-w-[68rem] flex-col outline-none data-[state=closed]:animate-[drawer-out_180ms_ease-in] data-[state=open]:animate-[drawer-in_320ms_cubic-bezier(0.22,1,0.36,1)] sm:inset-y-3 sm:right-3 sm:w-[calc(100%-1.5rem)] sm:rounded-2xl">
          <div className="flex shrink-0 items-center justify-between gap-4 px-5 pt-4 pb-3 sm:px-7"><Dialog.Title className="text-xl">Experiments</Dialog.Title><Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></Dialog.Close></div>
          <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-8 sm:px-7">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-9 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div className="space-y-7">
                <section className="rounded-xl bg-white/5 p-4">
                  <h3 className="text-base">Measure the plan as it is now</h3>
                  <p className="mt-1.5 text-sm text-muted">{describe(setup)}. {people(setup)}.</p>
                  {running ? (
                    <div className="mt-4">
                      <div className="h-1.5 overflow-hidden rounded-full bg-flow/20" role="progressbar" aria-label="Crowds finished" aria-valuemin={0} aria-valuemax={running.total} aria-valuenow={running.done}><div className="h-full rounded-full bg-flow transition-[width] duration-300" style={{ width: `${(100 * running.done) / running.total}%` }} /></div>
                      <p className="mt-2 text-sm" role="status"><span className="num">{running.done} of {running.total}</span> crowds are out</p>
                      <Button variant="outline" size="sm" className="mt-3 w-full" onClick={stop}><Square aria-hidden />Stop</Button>
                    </div>
                  ) : (
                    <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); if (title.trim().length >= 2) void start(); }}>
                      <div className="text-sm"><label htmlFor={nameId}>Name</label><Input id={nameId} value={title} maxLength={80} onChange={(e) => setName(e.target.value)} className="mt-1 h-10 text-sm" /></div>
                      <Segments label="How many crowds" value={size} options={SIZES} onChange={setSize} className="[&_button]:px-1 [&_button]:text-[0.8125rem]" />
                      <Button type="submit" size="sm" className="h-10 w-full" disabled={title.trim().length < 2}><Play aria-hidden fill="currentColor" />Run and save</Button>
                      <p className="text-[0.8125rem] text-muted">A few seconds for each crowd. You can close this panel meanwhile.</p>
                    </form>
                  )}
                </section>
                {problem && <p role="alert" className="rounded-xl bg-alert/15 px-4 py-3 text-sm text-alert-text">{problem}</p>}
                <section>
                  <h3 className="text-sm font-medium text-muted">Choose A and B</h3>
                  <ul className="-mx-2 mt-2 space-y-0.5">
                    {all.map((e) => (
                      <li key={e.id} className="rounded-xl px-2 py-2 hover:bg-white/4">
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium" title={e.name}>{e.name}</span><span className="num block text-[0.8125rem] text-muted">{e.metrics.t95_seconds === null ? "not all out" : `${formatNumber(e.metrics.t95_seconds)} s`}, {e.metrics.replications} crowds</span></span>
                          {(["a", "b"] as const).map((side) => { const on = (side === "a" ? a : b).id === e.id; return <button key={side} type="button" aria-pressed={on} aria-label={`Use ${e.name} as ${side.toUpperCase()}`} onClick={() => onPair(side === "a" ? { a: e.id, b: b.id } : { a: a.id, b: e.id })} className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold transition-colors", on ? "text-obsidian" : "bg-white/6 text-muted hover:bg-white/14 hover:text-ink")} style={on ? { background: side === "a" ? "#e8761a" : "#0ea5e9" } : undefined}>{side.toUpperCase()}</button>; })}
                        </div>
                        {e.origin !== "built-in" && (
                          <div className="mt-1 -ml-2 flex">
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-[0.8125rem]" onClick={() => onShow(e)}><MapIcon aria-hidden />Show on the plan</Button>
                            {e.origin === "unsaved" && <Button variant="ghost" size="sm" className="h-7 px-2 text-[0.8125rem] text-elderly" onClick={async () => { const id = await saveAgain(e); onPair({ a: a.id === e.id ? id : a.id, b: b.id === e.id ? id : b.id }); }}><UploadCloud aria-hidden />Save</Button>}
                            <Button variant="ghost" size="icon" className="ml-auto size-7" aria-label={`Delete ${e.name}`} title="Delete" onClick={() => remove(e)}><Trash2 /></Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
              <Comparison key={`${a.id} ${b.id}`} venueName={venueName} a={a} b={b} />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
