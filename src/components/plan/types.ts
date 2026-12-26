import type { Simulation, Telemetry, Portrait } from "@/lib/sim/engine";
import type { RoutePair } from "@/lib/routes";
import type { StudioRun, StudioVenue } from "@/lib/studio";
import type { Landmark, Point, Sign } from "@/lib/venue/types";
import type { Place } from "@/lib/venue/place";

export type PlanVenue = Pick<StudioVenue, "widthMeters" | "heightMeters" | "walls" | "spaces" | "exits" | "landmarks" | "signage" | "graph">;
export type PlanRun = Pick<StudioRun, "signs" | "blocked"> & { edgePeaks?: Record<string, number>; landmarks?: readonly Landmark[]; /** Ids of corridors. */ barred?: readonly string[] };
export type Layers = { agents: boolean; gaze: boolean; heat: boolean; signage: boolean; graph: boolean; landmarks: boolean; labels: boolean; grid: boolean };
export type Selection = { kind: "exit" | "corridor" | "sign" | "landmark"; id: string };
/** Pixels at each side that panels cover. The plan is fitted into what is left. */
export type Inset = { top: number; right: number; bottom: number; left: number };

/** What the panels show of a running simulation. Sent ten times a second, not sixty. */
export type Report = { telemetry: Telemetry; portrait: Portrait | null; series: Simulation["series"]; leftBy: Record<string, number>; readers: number[] };
export type Live = {
  simulation: Simulation; playing: boolean; speed: number; follow: number | null;
  onReport?: (report: Report) => void; onFollow?: (person: number | null) => void; onDone?: () => void;
};

/** Something that can be added to the plan. */
export type Item = { kind: "sign"; item: Sign } | { kind: "landmark"; item: Landmark };
/** An item on its way: under the pointer, and not yet part of the plan. */
export type Ghost = Item & { place: Place; /** Shown instead of where it stands. */ note?: string };
export type Editing = {
  place: (at: Point) => Place;
  /** A new item as it should be at this place: a sign points somewhere sensible from here. */
  aim: (item: Item, at: Point) => Item;
  onMove: (id: string, place: Place) => void;
  onTurn: (id: string, degrees: number) => void;
  onRemove: (id: string) => void;
};
/** What the palette needs from the plan while something is dragged out of it. */
export type PlanHandle = { drag: (item: Item, clientX: number, clientY: number) => void; drop: () => Place | null; middle: () => Point };
export type RouteView = { pair: RoutePair | null; from: string; to: string; onPick: (node: string) => void };
