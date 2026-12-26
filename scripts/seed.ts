import { db } from "../src/lib/db/client";
import { ensureVenues } from "../src/lib/demo/seed";

/** Puts both buildings and their benchmarks into the database in DATABASE_URL, as its owner. */
console.log((await ensureVenues()) ? "Both buildings are stored." : "The database is up to date.");
await db().$client.end();
