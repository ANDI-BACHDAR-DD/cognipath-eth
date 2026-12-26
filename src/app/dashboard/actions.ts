"use server";

import { currentUser } from "@/lib/auth";
import { dropExperiment, storeExperiment, type NewExperiment, type SaveResult } from "@/lib/experiments";
import type { VenueCode } from "@/lib/venue/types";

// The database decides who may do what. The check here only spares it the call.
export async function saveExperiment(code: VenueCode, experiment: NewExperiment): Promise<SaveResult> {
  return (await currentUser()) ? storeExperiment(code, experiment) : { ok: false, reason: "failed" };
}
export async function deleteExperiment(id: string): Promise<boolean> {
  return (await currentUser()) ? dropExperiment(id) : false;
}
