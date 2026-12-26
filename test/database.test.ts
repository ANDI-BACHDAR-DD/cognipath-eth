import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { BENCHMARKS } from "@/lib/benchmark";
import { asServer, asUser, type Actor } from "@/lib/db/client";
import { experimentRuns, profiles, venues } from "@/lib/db/schema";
import { benchmarkId, ensureVenues, venueId } from "@/lib/demo/seed";
import { rateLimit } from "@/lib/rate-limit";
import { loadStudio } from "@/lib/studio";
import { DATASET_VERSION, PLANS } from "@/lib/venue";
import { VENUES } from "@/lib/venue/types";
import { admin, CHECK, DENIED, failsWith, signUp } from "./support/fixtures";

let demo: string;
let anna: string;
let budi: string;
const visit = (session: string): Actor => ({ id: demo, session });
const metrics = BENCHMARKS.ZRH_HB[0]!.metrics;

/** Saves a run the way a signed-in person would. */
async function save(actor: Actor, change: { ownerId?: string | null; sessionKey?: string | null; mix?: [number, number, number]; metrics?: object } = {}) {
  const id = randomUUID();
  const { ownerId, sessionKey, mix: [c, t, e], metrics: m } = { ownerId: typeof actor === "string" ? actor : actor.id, sessionKey: typeof actor === "string" ? null : (actor.session ?? null), mix: [40, 40, 20] as [number, number, number], metrics, ...change };
  await asUser(actor, (tx) => tx.execute(sql`insert into cognipath.experiment_runs (id, owner_id, venue_id, name, scenario_tag, engine, agent_count, commuter_pct, tourist_pct, elderly_pct, metrics_summary, session_key)
    values (${id}, ${ownerId}, ${venueId("ZRH_HB")}, 'Mine', 'BASELINE', 'GRAPH_REFERENCE', 500, ${c}, ${t}, ${e}, ${JSON.stringify(m)}::jsonb, ${sessionKey})`));
  return id;
}
const seen = (actor: Actor) => asUser(actor, async (tx) => (await tx.select({ id: experimentRuns.id }).from(experimentRuns)).map((r) => r.id));

beforeAll(async () => {
  [demo, anna, budi] = [await signUp({ demo: true }), await signUp({ name: "Anna" }), await signUp({ name: "Budi" })];
  await ensureVenues();
});

describe("the seeder", () => {
  it("stores both buildings and their benchmarks exactly", async () => {
    for (const code of VENUES) {
      const { venue, runs } = (await loadStudio(anna, code))!;
      const plan = PLANS[code];
      expect(venue).toMatchObject({ code, name: plan.name, widthMeters: plan.width_meters, walls: plan.walls, spaces: plan.spaces, exits: plan.exits, landmarks: plan.landmarks, signage: plan.signage, graph: plan.graph });
      expect(runs.map((r) => r.tag)).toEqual(["BASELINE", "INTERVENTION", "EMERGENCY_CLOSURE"]);
      expect(runs.map((r) => r.metrics)).toEqual(BENCHMARKS[code].map((b) => b.metrics));
      expect(runs.map((r) => r.signs.length)).toEqual([0, 2, 0]);
    }
  });

  it("builds once, also when visitors arrive together, and again after an update, without touching their runs", async () => {
    expect(await Promise.all([1, 2, 3].map(() => ensureVenues()))).toEqual([false, false, false]);
    const own = await save(anna);
    await admin`delete from cognipath.experiment_runs where is_benchmark and venue_id = ${venueId("YIA_TERM")}`;
    await admin`delete from cognipath.venues where code = 'YIA_TERM'`;
    expect(await ensureVenues()).toBe(true);
    const [after] = await admin`select (select count(*)::int from cognipath.experiment_runs where is_benchmark) benchmarks, (select count(*)::int from cognipath.experiment_runs where id = ${own}) own, (select min(dataset_version) from cognipath.venues) version`;
    expect(after).toEqual({ benchmarks: 6, own: 1, version: DATASET_VERSION });
  });

  it("clears what demo visitors left a day ago, and nothing of members", async () => {
    const [old, fresh, member] = [await save(visit("old")), await save(visit("fresh")), await save(budi)];
    await admin`update cognipath.experiment_runs set created_at = now() - interval '2 days' where id in (${old}, ${member})`;
    await ensureVenues();
    const left = (await admin`select id from cognipath.experiment_runs where id in (${old}, ${fresh}, ${member})`).map((r) => r.id);
    expect(left.sort()).toEqual([fresh, member].sort());
  });
});

describe("row-level security", () => {
  it("shows the benchmarks to everyone, and a run only to its owner", async () => {
    const mine = await save(anna);
    expect(await seen(anna)).toEqual(expect.arrayContaining([mine, benchmarkId("ZRH_HB", "BASELINE"), benchmarkId("YIA_TERM", "INTERVENTION")]));
    expect(await seen(budi)).not.toContain(mine);
    expect(await seen(budi)).toContain(benchmarkId("ZRH_HB", "BASELINE"));
  });

  it("keeps visitors of the demo account apart", async () => {
    const mine = await save(visit("one"));
    expect(await seen(visit("one"))).toContain(mine);
    expect(await seen(visit("two"))).not.toContain(mine);
  });

  it("refuses runs in somebody else's name, or without this visitor's mark", async () => {
    expect(await failsWith(save(anna, { ownerId: budi }))).toBe(DENIED);
    expect(await failsWith(save(visit("one"), { sessionKey: "two" }))).toBe(DENIED);
    expect(await failsWith(save(anna, { ownerId: null }))).toBeDefined();
  });

  it("lets nobody change the benchmarks, the buildings, or what a run measured", async () => {
    const id = benchmarkId("ZRH_HB", "BASELINE");
    await asUser(anna, (tx) => tx.delete(experimentRuns).where(eq(experimentRuns.id, id)));
    await asUser(anna, (tx) => tx.update(experimentRuns).set({ name: "Taken" }).where(eq(experimentRuns.id, id)));
    expect((await admin`select name from cognipath.experiment_runs where id = ${id}`)[0]!.name).toBe("Baseline signs");
    expect(await failsWith(asUser(anna, (tx) => tx.update(venues).set({ name: "Taken" })))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.delete(venues)))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.update(experimentRuns).set({ isBenchmark: true })))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.update(experimentRuns).set({ metrics })))).toBe(DENIED);
  });

  it("shows people their own profile only, and lets no visitor rename the demo account", async () => {
    expect((await asUser(anna, (tx) => tx.select().from(profiles))).map((p) => p.fullName)).toEqual(["Anna"]);
    await asUser(visit("one"), (tx) => tx.update(profiles).set({ fullName: "Taken" }).where(eq(profiles.id, demo)));
    expect((await admin`select full_name from cognipath.profiles where id = ${demo}`)[0]!.full_name).toBe("Test User");
  });

  it("gives nothing to someone who is not signed in, nor to Supabase's browser roles", async () => {
    const nobody = await asServer(async (tx) => {
      await tx.execute(sql`set local role cognipath_member`);
      return [await tx.select({ id: venues.id }).from(venues), await tx.select({ id: experimentRuns.id }).from(experimentRuns)].map((r) => r.length);
    });
    expect(nobody).toEqual([0, 0]);
    for (const role of ["anon", "authenticated"]) {
      expect(await failsWith(admin.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); await tx`select * from cognipath.venues`; }))).toBe(DENIED);
    }
  });
});

describe("the database itself", () => {
  it("refuses a population that does not add up, and results without their numbers", async () => {
    expect(await failsWith(save(anna, { mix: [40, 40, 30] }))).toBe(CHECK);
    expect(await failsWith(save(anna, { metrics: { t95_seconds: 1 } }))).toBe(CHECK);
  });

  it("protects the login of the demo account, and only that one", async () => {
    expect(await failsWith(admin`update auth.users set encrypted_password = 'x' where id = ${demo}`)).toBe("P0001");
    expect(await failsWith(admin`update auth.users set email = 'x@example.com' where id = ${demo}`)).toBe("P0001");
    expect(await failsWith(admin`update auth.users set encrypted_password = 'x' where id = ${anna}`)).toBeUndefined();
  });

  it("counts requests", async () => {
    const who = randomUUID();
    await rateLimit("test", who, 2, 3600);
    await rateLimit("test", who, 2, 3600);
    await expect(rateLimit("test", who, 2, 3600)).rejects.toMatchObject({ status: 429 });
  });
});
