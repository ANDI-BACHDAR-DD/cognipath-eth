import { block, edges, exitNodes, junction, pillars, room } from "./build";
import type { Exit, Venue } from "./types";

// A schematic of the departure level of Yogyakarta International Airport. Three check-in islands and the named artworks are real;
// measures, the number of doors and all positions are assumptions, not a survey.
const exits: Exit[] = [
  { id: "x-door-1", label: "Door 1", x: 30, y: 104, width: 5, is_blocked: false, kind: "street", outward_deg: 90 },
  { id: "x-door-2", label: "Door 2", x: 78, y: 104, width: 5, is_blocked: false, kind: "street", outward_deg: 90 },
  { id: "x-door-3", label: "Door 3", x: 138, y: 104, width: 5, is_blocked: false, kind: "street", outward_deg: 90 },
  { id: "x-door-4", label: "Door 4", x: 186, y: 104, width: 5, is_blocked: false, kind: "street", outward_deg: 90 },
  { id: "x-rail-link", label: "Rail link", x: 212, y: 72, width: 6, is_blocked: false, kind: "rail", outward_deg: 0 },
  { id: "x-stairs-west", label: "West stairs", x: 4, y: 23, width: 3, is_blocked: false, kind: "stairs", outward_deg: 180 },
  { id: "x-stairs-east", label: "East stairs", x: 212, y: 23, width: 3, is_blocked: false, kind: "stairs", outward_deg: 0 },
];

export const YOGYAKARTA: Venue = {
  code: "YIA_TERM", name: "Yogyakarta International Airport Departure Hall", place: "Kulon Progo, Indonesia", width_meters: 216, height_meters: 112,
  spaces: [
    { id: "check-in-hall", label: "Check-in hall", kind: "hall", x: 4, y: 38, w: 208, h: 66 },
    { id: "airside", label: "Airside concourse", kind: "secure", x: 4, y: 8, w: 208, h: 30 },
  ],
  walls: [
    ...room(4, 38, 208, 66, { n: [[58, 94], [130, 150]], e: [[69, 75]], s: [[27.5, 32.5], [75.5, 80.5], [135.5, 140.5], [183.5, 188.5]] }),
    ...room(4, 8, 208, 30, { e: [[21.5, 24.5]], s: false, w: [[21.5, 24.5]] }),
    // Three check-in islands, X-ray cabins, shops and airline offices.
    ...block(47, 56, 14, 30, "counter"), ...block(101, 56, 14, 30, "counter"), ...block(155, 56, 14, 30, "counter"),
    ...[62, 70, 78, 86].flatMap((x) => block(x, 34, 3, 8, "counter")), ...[134, 142].flatMap((x) => block(x, 34, 3, 8, "counter")),
    ...block(100, 40.5, 16, 5), ...block(6, 46, 12, 18), ...block(198, 46, 12, 18), ...block(20, 10, 22, 6), ...block(150, 10, 22, 6),
    // Bases of the two large statues.
    ...block(106.5, 98, 3, 3, "counter"), ...block(106.5, 30, 3, 3, "counter"),
    ...pillars(1.8, [[12, 90], [54, 91], [108, 91], [162, 91], [204, 90], [54, 46], [162, 46], [54, 30], [162, 30], [90, 14], [126, 14], [196, 14]]),
  ],
  exits,
  landmarks: [
    { id: "bedaya-kinjeng-wesi", name: "Bedaya Kinjeng Wesi", x: 108, y: 99.5, visual_salience: 0.93, structural_salience: 0.71 },
    { id: "hamemayu-hayuningrat", name: "Hamemayu Hayuningrat", x: 108, y: 31.5, visual_salience: 0.9, structural_salience: 0.77 },
    { id: "jogja-on-the-move", name: "Jogja on the Move relief", x: 180, y: 39.5, visual_salience: 0.72, structural_salience: 0.4 },
    { id: "among-bocah", name: "Among Bocah", x: 20, y: 84, visual_salience: 0.68, structural_salience: 0.33 },
    { id: "island-b", name: "Check-in Island B", x: 108, y: 71, visual_salience: 0.6, structural_salience: 0.88 },
  ],
  signage: [
    { id: "s-01", label: "Pintu 1 / Door 1", target_exit_id: "x-door-1", x: 30, y: 102.5, angle_deg: 270, range_m: 26 },
    { id: "s-02", label: "Pintu 2 / Door 2", target_exit_id: "x-door-2", x: 78, y: 102.5, angle_deg: 270, range_m: 26 },
    { id: "s-03", label: "Pintu 3 / Door 3", target_exit_id: "x-door-3", x: 138, y: 102.5, angle_deg: 270, range_m: 26 },
    { id: "s-04", label: "Pintu 4 / Door 4", target_exit_id: "x-door-4", x: 186, y: 102.5, angle_deg: 270, range_m: 26 },
    { id: "s-05", label: "Kereta / Rail link", target_exit_id: "x-rail-link", x: 210.5, y: 72, angle_deg: 180, range_m: 28 },
    { id: "s-06", label: "Tangga / Stairs", target_exit_id: "x-stairs-west", x: 6, y: 23, angle_deg: 0, range_m: 34 },
    { id: "s-07", label: "Tangga / Stairs", target_exit_id: "x-stairs-east", x: 210, y: 23, angle_deg: 180, range_m: 34 },
    { id: "s-08", label: "Pintu 2 / Door 2", target_exit_id: "x-door-2", x: 75.5, y: 42, angle_deg: 270, range_m: 20 },
  ],
  graph: {
    nodes: [
      junction("south-1", 30, 95, "Behind door 1", 5), junction("south-2", 78, 95, "Behind door 2", 6), junction("south-3", 138, 95, "Behind door 3", 6), junction("south-4", 186, 95, "Behind door 4", 4),
      junction("aisle-1", 32, 70, "Aisle west of island A", 10), junction("aisle-2", 81, 70, "Aisle between A and B", 16), junction("aisle-3", 135, 70, "Aisle between B and C", 16), junction("aisle-4", 184, 72, "Aisle east of island C", 8),
      junction("north-1", 32, 51, "North-west corner", 3), junction("security-domestic", 75.5, 51, "Domestic security", 12), junction("security-international", 139.5, 51, "International security", 9), junction("north-4", 184, 51, "North-east corner", 3),
      junction("airside-1", 36, 23, "Airside west", 6), junction("airside-2", 75.5, 23, "Behind domestic security", 9), junction("airside-3", 108, 23, "Gate concourse", 10), junction("airside-4", 139.5, 23, "Behind international security", 7), junction("airside-5", 180, 23, "Airside east", 6),
      ...exitNodes(exits),
    ],
    edges: edges([
      ["south-1", "x-door-1", 6], ["south-2", "x-door-2", 6], ["south-3", "x-door-3", 6], ["south-4", "x-door-4", 6], ["aisle-4", "x-rail-link", 7], ["airside-1", "x-stairs-west", 6], ["airside-5", "x-stairs-east", 6],
      ["south-1", "south-2", 8], ["south-2", "south-3", 8], ["south-3", "south-4", 8],
      ["south-1", "aisle-1", 14], ["south-2", "aisle-2", 18], ["south-3", "aisle-3", 18], ["south-4", "aisle-4", 14],
      ["aisle-1", "north-1", 14], ["aisle-2", "security-domestic", 18], ["aisle-3", "security-international", 18], ["aisle-4", "north-4", 14],
      ["north-1", "security-domestic", 7], ["security-domestic", "security-international", 7], ["security-international", "north-4", 7],
      ["security-domestic", "airside-2", 4.5], ["security-international", "airside-4", 4.5],
      ["airside-1", "airside-2", 10], ["airside-2", "airside-3", 10], ["airside-3", "airside-4", 10], ["airside-4", "airside-5", 10],
    ]),
  },
  scenarios: [
    { tag: "BASELINE", name: "Baseline signs", description: "Every exit is open, with the eight signs of the plan.", added_signs: [], blocked_exits: [] },
    { tag: "INTERVENTION", name: "Two more signs", description: "Two signs are added in front of security, where the hall branches and nothing points to a door.", blocked_exits: [], added_signs: [
      { id: "n-01", label: "Pintu 2 / Door 2", target_exit_id: "x-door-2", x: 81, y: 56, angle_deg: 285, range_m: 30 },
      { id: "n-02", label: "Pintu 3 / Door 3", target_exit_id: "x-door-3", x: 135, y: 56, angle_deg: 270, range_m: 30 },
    ] },
    { tag: "EMERGENCY_CLOSURE", name: "Doors 2 and 3 closed", description: "The two doors in the middle are shut. Nobody is told, so people find out when they see them.", added_signs: [], blocked_exits: ["x-door-2", "x-door-3"] },
  ],
  agents: 1000, mix: { commuter: 30, tourist: 50, elderly: 20 },
};
