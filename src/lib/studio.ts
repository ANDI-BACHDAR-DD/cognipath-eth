import "server-only";
import { and, eq } from "drizzle-orm";
import { asUser, type Actor } from "./db/client";
import { experimentRuns, venues } from "./db/schema";
import { SCENARIO_TAGS, type VenueCode } from "./venue/types";

/** One building with its benchmark runs, as this person may see them. Null while the database is still empty. */
export async function loadStudio(actor: Actor, code: VenueCode) {
  return asUser(actor, async (tx) => {
    const [row] = await tx.select().from(venues).where(eq(venues.code, code));
    if (!row) return null;
    const { datasetVersion: _version, ...venue } = row;
    const runs = await tx.select({
      id: experimentRuns.id, name: experimentRuns.name, description: experimentRuns.description, tag: experimentRuns.scenarioTag, agents: experimentRuns.agentCount,
      commuter: experimentRuns.commuterPct, tourist: experimentRuns.touristPct, elderly: experimentRuns.elderlyPct, signs: experimentRuns.customSignage, blocked: experimentRuns.blockedExits, metrics: experimentRuns.metrics,
    }).from(experimentRuns).where(and(eq(experimentRuns.venueId, venue.id), eq(experimentRuns.isBenchmark, true)));
    if (!runs.length) return null;
    return { venue, runs: runs.sort((a, b) => SCENARIO_TAGS.indexOf(a.tag) - SCENARIO_TAGS.indexOf(b.tag)) };
  });
}
export type Studio = NonNullable<Awaited<ReturnType<typeof loadStudio>>>;
export type StudioVenue = Studio["venue"];
export type StudioRun = Studio["runs"][number];
