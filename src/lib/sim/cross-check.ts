import type { ScenarioTag, VenueCode } from "../venue/types";
import data from "./cross-check.json";

type Stat = { mean: number; sd: number };
export type CrossCheck = { code: VenueCode; tag: ScenarioTag; crowds: number; t95: Stat; meanEvac: Stat; wrong: Stat; paused: Stat; peak: Stat; load: Stat };
/** The social force simulation run without a screen. Written by `npm run cross-check`. */
export const CROSS_CHECK = data as CrossCheck[];
export const crossCheck = (code: VenueCode, tag: ScenarioTag) => CROSS_CHECK.find((c) => c.code === code && c.tag === tag)!;
