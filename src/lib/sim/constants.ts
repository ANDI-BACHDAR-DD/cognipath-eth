/** Helbing, Farkas and Vicsek (2000), Nature 407, 487: the forces between people, and between people and walls. */
export const FORCE = {
  mass: 80, relaxation: 0.5,
  repulsion: 2000, range: 0.08,
  body: 1.2e5, friction: 2.4e5,
  radius: { low: 0.25, high: 0.35 },
} as const;

/** Ours. How the published model is made to run at a fixed step, and how people look around. */
export const SIM = {
  step: 0.016, limit: 1200,
  hashCell: 2, navCell: 0.5,
  /** Beyond this gap between two bodies the repulsion is less than a tenth of a newton. */
  reach: 0.8,
  /** Extra room that people with reduced mobility keep, in metres. */
  comfort: 0.05,
  /** People react less to what is behind them: a weight of 0.5 there, and 1 straight ahead. */
  behind: 0.5,
  /** Contact friction is limited so that one step can slow two bodies down but never turn them around. */
  mostFriction: 2000, mostOverlap: 0.1,
  look: 15, think: 5, steer: 6,
  reading: 0.6, readingPace: 0.75,
  landmarkNear: 10, landmarkFar: 25,
  /** Seconds until half of the crowd that went a certain way is forgotten. */
  crowdMemory: 10,
  /** Radius of the density kernel of Helbing, Johansson and Al-Abideen (2007), in metres. */
  kernel: 1,
} as const;

export const STATES = ["WAITING", "NAVIGATING", "SCANNING_SIGNAGE", "HESITATING", "HERDING", "OUT"] as const;
export type AgentState = (typeof STATES)[number];
export const KINDS = ["commuter", "tourist", "elderly"] as const;
export type Kind = (typeof KINDS)[number];
