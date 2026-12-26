import type { VenueCode } from "../venue/types";
import data from "./benchmarks.json";
import type { Benchmark } from "./types";

/** Written by `npm run benchmarks`. */
export const BENCHMARKS = data as unknown as Record<VenueCode, Benchmark[]>;
