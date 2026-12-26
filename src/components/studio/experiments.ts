"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteExperiment, saveExperiment } from "@/app/dashboard/actions";
import { builtInExperiments } from "@/lib/experiment/built-in";
import type { Order } from "@/lib/experiment/crowd.worker";
import { seedsFor, summarize, tagOf, type Crowd } from "@/lib/experiment/run";
import type { Experiment, Setup } from "@/lib/experiment/types";
import type { SimVenue } from "@/lib/sim/engine";
import type { StudioRun, StudioVenue } from "@/lib/studio";

const REASONS = { full: "There is room for 60 experiments. Delete one to save this one.", invalid: "The database would not take this experiment. It stays here until you close the page.", failed: "The database did not answer. The experiment stays here until you close the page." } as const;
type Running = { name: string; done: number; total: number };

/** Runs experiments on as many threads as the device can spare, and keeps the list of them. */
export function useExperiments(venue: StudioVenue, runs: readonly StudioRun[], loaded: Experiment[] | null) {
  const [mine, setMine] = useState<Experiment[]>(loaded ?? []);
  const [running, setRunning] = useState<Running | null>(null);
  const [problem, setProblem] = useState<string | null>(loaded ? null : "Saved experiments could not be loaded. New ones stay here until you close the page.");
  const workers = useRef<Worker[]>([]);
  const serial = useRef(0);
  const builtIn = useMemo(() => builtInExperiments(venue.code, runs), [venue.code, runs]);

  const stop = useCallback(() => { workers.current.forEach((w) => w.terminate()); workers.current = []; setRunning(null); }, []);
  useEffect(() => () => workers.current.forEach((w) => w.terminate()), []);

  const store = async (experiment: Experiment): Promise<Experiment> => {
    const { id: _, origin: __, ...rest } = experiment;
    const result = await saveExperiment(venue.code, rest).catch(() => ({ ok: false, reason: "failed" }) as const);
    setProblem(result.ok ? null : REASONS[result.reason]);
    return result.ok ? result.experiment : experiment;
  };
  /** Resolves with the id of the finished experiment, or null when it was stopped or broke. */
  const run = (setup: Setup, name: string, crowds: number) => new Promise<string | null>((resolve) => {
    stop();
    const { widthMeters: width_meters, heightMeters: height_meters, ...plan } = venue;
    const simVenue: SimVenue = { ...plan, width_meters, height_meters };
    const waiting = seedsFor(crowds);
    const done: Crowd[] = [];
    setRunning({ name, done: 0, total: crowds });
    setProblem(null);
    // One thread stays free for the page itself.
    const threads = Math.min(crowds, 6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
    const next = (worker: Worker) => { const seed = waiting.shift(); if (seed !== undefined) worker.postMessage({ venue: simVenue, setup, seed } satisfies Order); };
    workers.current = Array.from({ length: threads }, () => {
      const worker = new Worker(new URL("../../lib/experiment/crowd.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = async ({ data }: MessageEvent<Crowd>) => {
        done.push(data);
        setRunning({ name, done: done.length, total: crowds });
        if (done.length < crowds) return next(worker);
        workers.current.forEach((w) => w.terminate());
        workers.current = [];
        const fresh: Experiment = { ...setup, id: `unsaved-${serial.current++}`, name, tag: tagOf(setup), metrics: summarize(done, setup.agents), origin: "unsaved" };
        const kept = await store(fresh);
        setMine((list) => [kept, ...list]);
        setRunning(null);
        resolve(kept.id);
      };
      worker.onerror = () => { stop(); setProblem("The simulation stopped with an error. Try again, or with fewer people."); resolve(null); };
      return worker;
    });
    workers.current.forEach(next);
  });
  const remove = async (experiment: Experiment) => {
    if (experiment.origin === "saved" && !(await deleteExperiment(experiment.id).catch(() => false))) return setProblem("It could not be deleted. Try again.");
    setProblem(null);
    setMine((list) => list.filter((e) => e.id !== experiment.id));
  };
  const saveAgain = async (experiment: Experiment) => {
    const kept = await store(experiment);
    setMine((list) => list.map((e) => (e.id === experiment.id ? kept : e)));
    return kept.id;
  };
  return { all: useMemo(() => [...mine, ...builtIn], [mine, builtIn]), running, problem, run, stop, remove, saveAgain };
}
export type Experiments = ReturnType<typeof useExperiments>;
