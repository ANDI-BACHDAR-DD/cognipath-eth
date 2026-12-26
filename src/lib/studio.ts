import "server-only";
import { BENCHMARKS } from "./benchmark";
import type { MetricsSummary } from "./benchmark/types";
import { log } from "./log";
import { supabaseForUser } from "./supabase/server";
import { PLANS } from "./venue";
import type { Exit, Landmark, NavGraph, ScenarioTag, Sign, Space, VenueCode, Wall } from "./venue/types";

/** What public.cognipath_studio returns. */
export type StudioVenue = {
  id: string; code: VenueCode; name: string; place: string; widthMeters: number; heightMeters: number;
  walls: Wall[]; spaces: Space[]; exits: Exit[]; landmarks: Landmark[]; signage: Sign[]; graph: NavGraph;
};
export type StudioRun = {
  id: string; name: string; description: string; tag: ScenarioTag; agents: number; commuter: number; tourist: number; elderly: number;
  signs: Sign[]; blocked: string[]; metrics: MetricsSummary;
};
export type Studio = { name: string; venue: StudioVenue; runs: StudioRun[]; /** The database did not answer, and this is the copy that ships with the app. */ builtIn?: boolean };

/** The same plans and benchmarks the seeder stores, straight from the code. */
export function builtInStudio(code: VenueCode): Studio {
  const { width_meters, height_meters, scenarios, agents, mix, ...plan } = PLANS[code];
  return {
    name: "", builtIn: true, venue: { id: code, ...plan, widthMeters: width_meters, heightMeters: height_meters },
    runs: scenarios.map((s) => ({ id: `${code}-${s.tag}`, name: s.name, description: s.description, tag: s.tag, agents, ...mix, signs: s.added_signs, blocked: s.blocked_exits, metrics: BENCHMARKS[code].find((b) => b.tag === s.tag)!.metrics })),
  };
}

/** One building with its benchmark runs, as the signed-in person may see them. Nobody has to stand before a closed door because the database sleeps. */
export async function loadStudio(code: VenueCode): Promise<Studio> {
  const { data, error } = await (await supabaseForUser()).rpc("cognipath_studio", { p_code: code });
  const studio = data as Studio | null;
  if (!error && studio?.runs.length) return studio;
  log("error", "studio.database_failed", { code: error?.code ?? "empty", message: error?.message });
  return builtInStudio(code);
}
