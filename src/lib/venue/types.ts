/** Metres. x runs east, y runs south, the origin is the north-west corner of the plan. Angles are degrees clockwise from east. */
export type Point = { x: number; y: number };

export const VENUES = ["ZRH_HB", "YIA_TERM"] as const;
export type VenueCode = (typeof VENUES)[number];

/** Counters are obstacles to feet but not to eyes: people read overhead signs across them. Everything else blocks both. */
export type WallKind = "structure" | "partition" | "pillar" | "counter";
export type Wall = { x1: number; y1: number; x2: number; y2: number; thickness: number; kind: WallKind };

export type Space = { id: string; label: string; kind: "hall" | "passage" | "room" | "secure"; x: number; y: number; w: number; h: number };

export type ExitKind = "street" | "stairs" | "escalator" | "rail";
/** x and y are the middle of the opening. outward_deg points out of the building. */
export type Exit = { id: string; label: string; x: number; y: number; width: number; is_blocked: boolean; kind: ExitKind; outward_deg: number };

/** Both saliences run from 0 to 1. Visual: how much it stands out. Structural: how much it sits where routes meet. */
export type Landmark = { id: string; name: string; x: number; y: number; visual_salience: number; structural_salience: number };

/** angle_deg is where the face of the sign looks, so its readers stand on that side. */
export type Sign = { id: string; label: string; target_exit_id: string; x: number; y: number; angle_deg: number; range_m: number };

/** occupancy is the share of people who are near this node when the alarm starts, before scaling to 1. */
export type NavNode = { id: string; x: number; y: number; kind: "junction" | "exit"; label: string; occupancy: number };
export type NavEdge = { id: string; a: string; b: string; width_m: number };
export type NavGraph = { nodes: NavNode[]; edges: NavEdge[] };

export const SCENARIO_TAGS = ["BASELINE", "INTERVENTION", "EMERGENCY_CLOSURE"] as const;
export type ScenarioTag = (typeof SCENARIO_TAGS)[number];
/** What is different from the plan as it stands: signs that are added, exits that are closed. */
export type Scenario = { tag: ScenarioTag; name: string; description: string; added_signs: Sign[]; blocked_exits: string[] };

export type Mix = { commuter: number; tourist: number; elderly: number };

export type Venue = {
  code: VenueCode; name: string; place: string; width_meters: number; height_meters: number;
  walls: Wall[]; spaces: Space[]; exits: Exit[]; landmarks: Landmark[]; signage: Sign[]; graph: NavGraph; scenarios: Scenario[];
  agents: number; mix: Mix;
};
