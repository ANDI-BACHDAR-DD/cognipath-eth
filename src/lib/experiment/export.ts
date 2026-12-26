import { arePaired, compare, MEASURES } from "./stats";
import type { Experiment } from "./types";

const TEX: Record<string, string> = { "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "&": "\\&", "%": "\\%", $: "\\$", "#": "\\#", _: "\\_", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}", "–": "--", "²": "\\textsuperscript{2}" };
export const tex = (text: string) => text.replace(/[\\{}&%$#_~^–²]/g, (c) => TEX[c]!);
const unit = (u: string) => (u === "/m²" ? "m$^{-2}$" : u === "%" ? "\\%" : u);
/** Shorter than on the screen, so that the table fits into one column of text. */
const ROWS = { t95: "$T_{95}$", mean: "Mean evacuation time", wrong: "Wrong turns", paused: "Stopped to look", peak: "Peak density", load: "Cognitive load" } as const;
const crowdOf = (e: Experiment) => `${e.agents.toLocaleString("en-US")} people (${e.commuter}\\% know the building, ${e.tourist}\\% first-time visitors, ${e.elderly}\\% slower)`;

/** A table for a paper. Needs the package booktabs. */
export function toLatex(venue: string, a: Experiment, b: Experiment): string {
  const rows = compare(a, b).map((d) => {
    const cell = (s: typeof d.a) => (s ? `$${s.mean.toFixed(d.digits)} \\pm ${s.sd.toFixed(d.digits)}$` : "--");
    return `    ${ROWS[d.key]} (${unit(d.unit)}) & ${cell(d.a)} & ${cell(d.b)} & ${d.diff ? `$${d.diff.mean.toFixed(d.digits)}$ $[${d.diff.low.toFixed(d.digits)}, ${d.diff.high.toFixed(d.digits)}]$` : "--"} \\\\`;
  });
  const same = a.agents === b.agents && a.commuter === b.commuter && a.tourist === b.tourist;
  const counts = a.metrics.replications === b.metrics.replications ? `${a.metrics.replications} simulated crowds each` : `${a.metrics.replications} and ${b.metrics.replications} simulated crowds`;
  return [
    "% Requires \\usepackage{booktabs}",
    "\\begin{table}[t]",
    "  \\centering",
    `  \\caption{${tex(venue)}: \`\`${tex(a.name)}'' (A) against \`\`${tex(b.name)}'' (B). Mean $\\pm$ standard deviation over ${counts}; difference B $-$ A with its 95\\% confidence interval (${arePaired(a, b) ? "paired $t$, same crowds" : "Welch"}). ${same ? `${crowdOf(a)}.` : `A: ${crowdOf(a)}. B: ${crowdOf(b)}.`} Social force simulation, not validated against an observed evacuation.}`,
    "  \\label{tab:cognipath-comparison}",
    "  \\begin{tabular}{lrrr}",
    "    \\toprule",
    "    Measure & A & B & Difference [95\\% CI] \\\\",
    "    \\midrule",
    ...rows,
    "    \\bottomrule",
    "  \\end{tabular}",
    "\\end{table}",
    "",
  ].join("\n");
}

/** Quotes where needed, and keeps a spreadsheet from reading a name as a formula. */
const cell = (v: string | number | null) => {
  if (v === null) return "";
  if (typeof v === "number") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
/** One line for each simulated crowd, so that anyone can do the statistics again. */
export function toCsv(venue: string, experiments: readonly Experiment[]): string {
  const head = ["venue", "experiment", "scenario", "people", "commuter_pct", "tourist_pct", "elderly_pct", "added_signs", "added_landmarks", "closed_exits", "closed_corridors", "seed", "t95_s", "mean_evac_s", "wrong_turn_pct", "stopped_to_look_pct", "peak_density_per_m2", "cognitive_load", "evacuated_pct"];
  const lines = experiments.flatMap((e) => e.metrics.replicas.map((r) => [venue, e.name, e.tag, e.agents, e.commuter, e.tourist, e.elderly, e.signs.length, e.landmarks.length, e.blocked.join(" "), e.barred.join(" "), r.seed, ...MEASURES.map((m) => r[m.key]), r.out]));
  return [head, ...lines].map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
}
