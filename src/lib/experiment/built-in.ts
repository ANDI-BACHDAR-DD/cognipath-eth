import type { StudioRun } from "../studio";
import { CROSS_CHECK } from "../sim/cross-check";
import type { VenueCode } from "../venue/types";
import type { Experiment } from "./types";

/** The scenarios of the plan, measured with the same crowds that every new experiment gets. */
export const builtInExperiments = (code: VenueCode, runs: readonly StudioRun[]): Experiment[] =>
  runs.flatMap(({ id, name, tag, agents, commuter, tourist, elderly, signs, blocked }) => {
    const found = CROSS_CHECK.find((c) => c.code === code && c.tag === tag);
    return found ? [{ id, name, tag, agents, commuter, tourist, elderly, signs, landmarks: [], blocked, barred: [], metrics: found.metrics, origin: "built-in" as const }] : [];
  });
