import { createHash } from "node:crypto";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { BENCHMARKS } from "../benchmark";
import { asServer, type Tx } from "../db/client";
import { experimentRuns, venues } from "../db/schema";
import { DATASET_VERSION, PLANS } from "../venue";
import { VENUES, type ScenarioTag, type VenueCode } from "../venue/types";

export const DEMO_EMAIL = "demo@cognipath.eth";
const DAY = 86_400_000;

/** The same id after every rebuild, so a link to a benchmark keeps working. Shaped like a version 4 UUID. */
export function stableId(name: string): string {
  const h = createHash("sha256").update(name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const venueId = (code: VenueCode) => stableId(`cognipath-venue:${code}`);
export const benchmarkId = (code: VenueCode, tag: ScenarioTag) => stableId(`cognipath-benchmark:${code}:${tag}`);

export function venueRow(code: VenueCode): typeof venues.$inferInsert {
  const v = PLANS[code];
  return { id: venueId(code), code, name: v.name, place: v.place, widthMeters: v.width_meters, heightMeters: v.height_meters, walls: v.walls, spaces: v.spaces, exits: v.exits, landmarks: v.landmarks, signage: v.signage, graph: v.graph, datasetVersion: DATASET_VERSION };
}
export function benchmarkRows(code: VenueCode): (typeof experimentRuns.$inferInsert)[] {
  const { scenarios, agents, mix } = PLANS[code];
  return scenarios.map((s) => {
    const metrics = BENCHMARKS[code].find((b) => b.tag === s.tag)?.metrics;
    if (!metrics) throw new Error(`No benchmark for ${code} ${s.tag}. Run: npm run benchmarks`);
    return { id: benchmarkId(code, s.tag), venueId: venueId(code), name: s.name, description: s.description, scenarioTag: s.tag, engine: "GRAPH_REFERENCE", agentCount: agents, commuterPct: mix.commuter, touristPct: mix.tourist, elderlyPct: mix.elderly, customSignage: s.added_signs, blockedExits: s.blocked_exits, metrics, isBenchmark: true };
  });
}

/**
 * Puts both buildings and their benchmarks into the database when they are missing or older than this build, and clears what demo
 * visitors left behind a day ago. The lock makes visitors who arrive together share one build. Returns whether it built.
 */
export async function ensureVenues(now = new Date()): Promise<boolean> {
  return asServer(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('cognipath-venues'))`);
    await tx.delete(experimentRuns).where(and(isNotNull(experimentRuns.sessionKey), lt(experimentRuns.createdAt, new Date(now.getTime() - DAY))));
    const present = await tx.select({ version: venues.datasetVersion }).from(venues);
    if (present.length === VENUES.length && present.every((v) => v.version >= DATASET_VERSION)) return false;
    for (const code of VENUES) await seedVenue(tx, code);
    return true;
  });
}

async function seedVenue(tx: Tx, code: VenueCode) {
  const { id, code: _, ...values } = venueRow(code);
  // Updated in place: deleting a venue would take the visitors' own runs in it along.
  await tx.insert(venues).values({ id, code, ...values }).onConflictDoUpdate({ target: venues.code, set: values });
  const rows = benchmarkRows(code);
  await tx.delete(experimentRuns).where(and(eq(experimentRuns.isBenchmark, true), inArray(experimentRuns.id, rows.map((r) => r.id!))));
  await tx.insert(experimentRuns).values(rows);
}
