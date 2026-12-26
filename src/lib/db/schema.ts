import { boolean, doublePrecision, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { MetricsSummary } from "../benchmark/types";
import type { Exit, Landmark, NavGraph, ScenarioTag, Sign, Space, VenueCode, Wall } from "../venue/types";

// Mirrors supabase/migrations, which is the source of truth.
export const cognipath = pgSchema("cognipath");
const at = (name: string) => timestamp(name, { withTimezone: true });

export const profiles = cognipath.table("profiles", {
  id: uuid("id").primaryKey(), email: text("email").notNull(), fullName: text("full_name").notNull(), createdAt: at("created_at").notNull().defaultNow(),
});

export const venues = cognipath.table("venues", {
  id: uuid("id").primaryKey().defaultRandom(), code: text("code").$type<VenueCode>().notNull(), name: text("name").notNull(), place: text("place").notNull(),
  widthMeters: doublePrecision("width_meters").notNull(), heightMeters: doublePrecision("height_meters").notNull(),
  walls: jsonb("walls_json").$type<Wall[]>().notNull(), spaces: jsonb("spaces_json").$type<Space[]>().notNull(), exits: jsonb("exits_json").$type<Exit[]>().notNull(),
  landmarks: jsonb("landmarks_json").$type<Landmark[]>().notNull(), signage: jsonb("default_signage_json").$type<Sign[]>().notNull(), graph: jsonb("nav_graph_json").$type<NavGraph>().notNull(),
  datasetVersion: integer("dataset_version").notNull(),
});

export type Engine = "GRAPH_REFERENCE" | "SOCIAL_FORCE";
export const experimentRuns = cognipath.table("experiment_runs", {
  id: uuid("id").primaryKey().defaultRandom(), ownerId: uuid("owner_id"), venueId: uuid("venue_id").notNull(), name: text("name").notNull(), description: text("description").notNull().default(""),
  scenarioTag: text("scenario_tag").$type<ScenarioTag>().notNull(), engine: text("engine").$type<Engine>().notNull(), agentCount: integer("agent_count").notNull(),
  commuterPct: integer("commuter_pct").notNull(), touristPct: integer("tourist_pct").notNull(), elderlyPct: integer("elderly_pct").notNull(),
  customSignage: jsonb("custom_signage_json").$type<Sign[]>().notNull().default([]), blockedExits: jsonb("blocked_exits_json").$type<string[]>().notNull().default([]),
  customLandmarks: jsonb("custom_landmarks_json").$type<Landmark[]>().notNull().default([]), barredCorridors: jsonb("barred_corridors_json").$type<string[]>().notNull().default([]),
  metrics: jsonb("metrics_summary").$type<MetricsSummary>().notNull(), isBenchmark: boolean("is_benchmark").notNull().default(false), sessionKey: text("session_key"), createdAt: at("created_at").notNull().defaultNow(),
});
