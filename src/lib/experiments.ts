import "server-only";
import { z } from "zod";
import type { Experiment } from "./experiment/types";
import { log } from "./log";
import { supabaseForUser } from "./supabase/server";
import { SCENARIO_TAGS, VENUES, type VenueCode } from "./venue/types";

const n = z.number().finite();
const id = z.string().min(1).max(80);
const pct = z.number().int().min(0).max(100);
const spot = { id, x: n.min(0).max(1000), y: n.min(0).max(1000) };
const metric = z.object({ t95_seconds: n.nullable(), mean_evac_seconds: n, wrong_turn_rate_pct: n, hesitation_rate_pct: n, peak_density_pax_m2: n, mean_cognitive_load: n });
/** Checked on the way in, because it comes from a browser, and on the way out, because an older version of the app may have written it. */
const body = z.object({
  name: z.string().trim().min(2).max(120), tag: z.enum(SCENARIO_TAGS),
  agents: z.number().int().min(100).max(1500), commuter: pct, tourist: pct, elderly: pct,
  signs: z.array(z.object({ ...spot, label: z.string().max(80), target_exit_id: id, angle_deg: n.min(0).max(360), range_m: n.min(1).max(60) })).max(32),
  landmarks: z.array(z.object({ ...spot, name: z.string().max(80), visual_salience: n.min(0).max(1), structural_salience: n.min(0).max(1) })).max(12),
  blocked: z.array(id).max(32), barred: z.array(id).max(32),
  metrics: metric.extend({
    evacuated_pct: n, replications: z.number().int().min(2).max(50),
    sd: metric.extend({ t95_seconds: n }),
    density_timeseries: z.array(z.object({ t: n, peak: n, evacuated_pct: n })).min(1).max(300), exit_shares: z.record(id, n),
    replicas: z.array(z.object({ seed: z.number().int(), t95: n.nullable(), mean: n, wrong: n, paused: n, peak: n, load: n, out: n })).min(2).max(50),
  }),
}).refine((e) => e.commuter + e.tourist + e.elderly === 100);
export type NewExperiment = z.infer<typeof body>;
const saved = z.intersection(body, z.object({ id: z.uuid() }));
const toExperiment = (row: z.infer<typeof saved>): Experiment => ({ ...row, origin: "saved" });

/** Null when the database did not answer. Then new experiments stay in the browser. */
export async function loadExperiments(code: VenueCode): Promise<Experiment[] | null> {
  const { data, error } = await (await supabaseForUser()).rpc("cognipath_experiments", { p_code: code });
  if (error) { log("error", "experiments.load_failed", { code: error.code, message: error.message }); return null; }
  return (data as unknown[]).flatMap((row) => { const r = saved.safeParse(row); if (!r.success) log("warn", "experiments.unreadable"); return r.success ? [toExperiment(r.data)] : []; });
}

export type SaveResult = { ok: true; experiment: Experiment } | { ok: false; reason: "full" | "invalid" | "failed" };
export async function storeExperiment(code: unknown, input: unknown): Promise<SaveResult> {
  const [venue, run] = [z.enum(VENUES).safeParse(code), body.safeParse(input)];
  if (!venue.success || !run.success) return { ok: false, reason: "invalid" };
  const { data, error } = await (await supabaseForUser()).rpc("cognipath_save_experiment", { p_code: venue.data, p_run: run.data });
  const row = saved.safeParse(data);
  if (!error && row.success) return { ok: true, experiment: toExperiment(row.data) };
  if (error?.code === "53400") return { ok: false, reason: "full" };
  log("error", "experiments.save_failed", { code: error?.code ?? "unreadable", message: error?.message });
  return { ok: false, reason: "failed" };
}
export async function dropExperiment(input: unknown): Promise<boolean> {
  const parsed = z.uuid().safeParse(input);
  if (!parsed.success) return false;
  const { data, error } = await (await supabaseForUser()).rpc("cognipath_delete_experiment", { p_id: parsed.data });
  if (error) log("error", "experiments.delete_failed", { code: error.code, message: error.message });
  return !error && data === true;
}
