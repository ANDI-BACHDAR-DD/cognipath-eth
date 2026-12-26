import type { SimVenue } from "../sim/engine";
import { runCrowd } from "./run";
import type { Setup } from "./types";

export type Order = { venue: SimVenue; setup: Setup; seed: number };

/** One crowd at a time, away from the thread that draws. */
self.onmessage = ({ data }: MessageEvent<Order>) => self.postMessage(runCrowd(data.venue, data.setup, data.seed));
