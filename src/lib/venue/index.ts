import type { Venue, VenueCode } from "./types";
import { YOGYAKARTA } from "./yogyakarta";
import { ZURICH } from "./zurich";

/** Raised whenever a plan or a benchmark changes. The seeder replaces older versions in the database. */
export const DATASET_VERSION = 1;
export const PLANS: Record<VenueCode, Venue> = { ZRH_HB: ZURICH, YIA_TERM: YOGYAKARTA };
