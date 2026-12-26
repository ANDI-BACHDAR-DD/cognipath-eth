import type { VenueCode } from "./types";

// Apart from the plans, so that the browser does not have to load both buildings to show their names.
export const SLUGS: Record<VenueCode, string> = { ZRH_HB: "zurich-hb", YIA_TERM: "yogyakarta-yia" };
export const SHORT_NAMES: Record<VenueCode, string> = { ZRH_HB: "Zurich HB", YIA_TERM: "Yogyakarta YIA" };
export const venueOf = (slug: unknown): VenueCode => (slug === SLUGS.YIA_TERM ? "YIA_TERM" : "ZRH_HB");
