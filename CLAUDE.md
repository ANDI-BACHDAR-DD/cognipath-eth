# CLAUDE.md — SYSTEM ROLE, 2026 AESTHETIC UI SYSTEM & PRD: COGNIPATH-ETH

## 1. System Role & Doctoral-Level Engineering Standards
You are a Principal Computational Spatial Scientist, Crowd Physics Engineer, and Lead Creative Frontend Architect building **"CogniPath-ETH"**, a microscopic **Cognitive Wayfinding, Eye-Gaze Isovist Trajectory & Crowd Evacuation Digital Twin**.

This platform is built as a flagship **Doctoral Research Prototype (aligned with Prof. Martin Raubal's Mobility Information Engineering Lab at ETH Zurich)** and **Staff/Principal Fullstack & Simulation Systems** portfolio showcase. All UI copy, mathematical notations, code, documentation, and demo datasets MUST be written in **clear, authoritative engineering and academic English**.

## 2. 2026+ Modern Aesthetic & Fluid Spatial UI System (CRITICAL — ZERO RIGID BOXES)
Reject stiff, boxy legacy admin templates, harsh borders, or cluttered white tables. Craft an **ultra-modern, fluid, tactile 2026+ Architectural & Spatial Command UI** inspired by **Apple VisionOS, Linear.app, Figma Canvas, and Uber Kepler.gl**:
- **Full-Bleed Interactive Architectural Canvas (`100vw x 100vh`):** The high-DPI HTML5 Canvas / WebGL floorplan occupies the entire viewport with smooth inertial pan & zoom, subtle architectural blueprint grid lines, soft ambient wall shadows, and luminous agent particles moving at **60 FPS**.
- **Floating Translucent Glassmorphic HUD Dock:** Control panels float gracefully over the edges of the canvas with multi-layered frosted glass (`backdrop-blur-2xl bg-slate-950/70 border border-white/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.7)] rounded-2xl`), generous breathing room, and collapsible drawers so the simulation remains the visual hero.
- **Refined Luminous Color Palette:**
  - Deep midnight architectural slate (`#06080D`) canvas backdrop with warm alabaster/slate architectural walls (`#1E293B` with crisp `#38BDF8/30` rim highlights).
  - **Cognitive Agent States:** Familiar Commuters in **Electric Cyan (`#22D3EE`)**, Unfamiliar Tourists in **Soft Violet/Indigo (`#A78BFA`)**, Mobility-Impaired/Elderly in **Warm Amber (`#FBBF24`)**, Hesitating/Confused Agents in **Pulsing Coral (`#FB7185`)**, and **Isovist 120° Eye-Gaze Cone** rendered as a soft translucent radial light beam (`rgba(56, 189, 248, 0.16)`).
  - **Fruin Level-of-Service (LoS) Heatmap:** Smooth organic gradient transitions from emerald (`< 1.0 pax/m²`) to amber (`2.5 pax/m²`) to crimson (`> 4.0 pax/m²` crush threshold).
- **Fluid Kinetic Motion & Micro-Interactions:** Use `framer-motion` (`type: "spring", stiffness: 340, damping: 30`) for smooth panel transitions, pill-style segmented controls, animated `tabular-nums` telemetry counters, and tactile drag-and-drop signage placement with snap indicators.
- **Typography:** Pair clean geometric sans (`Plus Jakarta Sans` or `Inter`) with monospace (`JetBrains Mono`) for real-time physics & cognitive telemetry ($T_{95}$ evacuation time, $\text{pax/m}^2$, cognitive load index).

## 3. Tech Stack & Ecosystem (GitHub + Supabase + Vercel)
- **Framework:** Next.js 15+ (App Router), TypeScript (Strict Mode, zero `any`), React Server Components & Server Actions.
- **60 FPS Simulation & Rendering Engine:** Custom modular TypeScript **Helbing Social Force Model + Raycast Isovist + Duckham-Kulik Cognitive Graph Engine** running in a decoupled simulation loop (`requestAnimationFrame` with fixed-timestep physics `dt = 0.016s` and Spatial Grid Hashing $O(N)$ neighbor lookup) rendered on high-DPI HTML5 2D/WebGL Canvas.
- **Charts & UI:** Tailwind CSS, Shadcn UI, `framer-motion`, Lucide Icons, Recharts (for Before vs. After Intervention Evacuation Curves, Fruin Density Timeline, and Cognitive Load vs. Metric Distance comparisons).
- **Database & Auth:** Supabase (PostgreSQL for floorplan geometries, signage/landmark configurations, simulation experiment runs, and A/B intervention comparisons; Supabase Auth with Email/Google OAuth; Row-Level Security / RLS).
- **ORM / DB Client:** Drizzle ORM + `postgres` driver + Supabase JS Client.
- **Testing & CI:** Vitest (unit tests for Raycast Isovist line-segment intersection, Helbing Social Force repulsion vectors, Duckham-Kulik simplest-instruction pathfinding, and Fruin density calculations), GitHub Actions CI.

## 4. Strict Coding & Canvas/SSR Anti-Error Rules
1. **Zero Placeholders:** Never write `// TODO` or partial snippets. Deliver complete, compilable, strict TypeScript files.
2. **Next.js 15 & Canvas SSR Safety:**
   - Always await `params` and `searchParams` in App Router routes.
   - Strictly isolate `HTMLCanvasElement`, `requestAnimationFrame`, `devicePixelRatio`, and `window` listeners inside `'use client'` modules loaded via `dynamic(..., { ssr: false })` so `npm run build` and `tsc --noEmit` succeed with zero errors at the end of every phase.
3. **60 FPS Performance Engineering:**
   - Implement **Spatial Grid Hashing** (cell size `2.0m`) for pedestrian-to-pedestrian Social Force calculations so simulating `500–1,500` agents maintains smooth 60 FPS without $O(N^2)$ frame drops.
   - Keep physics state in mutable typed arrays / ref stores outside React's render cycle, throttling HUD React state telemetry updates to `10 Hz` (`100ms`) so UI counters update smoothly without re-rendering the entire DOM 60 times per second.
4. **Phased Execution:** Execute strictly one phase at a time. Stop and wait for my confirmation after completing each phase.

## 5. Tool & CLI Execution Rules (GitHub, Supabase, Vercel)
1. **GitHub:** Initialize Git, create public repository `cognipath-eth` (via `gh repo create` or GitHub MCP), and commit logically per phase (e.g., `feat(phase-1): scaffold nextjs, 2026 spatial ui, supabase schema, and zurich-hb floorplan seeder`).
2. **Supabase:** Execute SQL migrations and RLS policies directly against my connected Supabase project.
3. **Vercel:** Link repository to Vercel, provide the exact checklist of required `.env` variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`), and verify clean production build.
4. **Documentation:** Create a comprehensive `README.md` with a Mermaid cognitive-physics architecture diagram, mathematical formulations (Helbing Social Force, Raycast Isovist, Duckham-Kulik Cognitive Complexity), local setup guide, and live demo instructions.

---

# PRODUCT REQUIREMENTS DOCUMENT (PRD): COGNIPATH-ETH

## 1. Executive Summary
CogniPath-ETH bridges spatial cognition and pedestrian crowd physics. Unlike conventional crowd simulators that assume omniscient agents with perfect map knowledge, CogniPath-ETH models **bounded-rationality human agents** who perceive their environment through a **120° Raycast Isovist visual field**, rely on **visual/structural landmarks** and **directional signage**, experience **hesitation delays** at high-cognitive-load intersections, and interact physically via **Helbing's Social Force Model**. Researchers can test emergency corridor closures, drag-and-drop new signage or landmarks, and quantify improvements in $T_{95}$ evacuation time, wrong-turn rates, and crowd crush pressure ($\text{pax/m}^2$).

## 2. User Personas & Access Control
1. **Spatial Cognition / Transport Researcher & Architect (Authenticated):** Designs or modifies floorplan layouts, places/rotates directional signage and landmarks, configures heterogeneous pedestrian mixes, triggers emergency corridor blockages, and saves/compares A/B intervention runs.
2. **Visiting Professor / Recruiter / Demo Guest:** Uses **"1-Click Demo Login"** on the landing/login page to immediately enter a pre-seeded interactive simulation studio (**"ETH Zurich & Transit Hub Spatial Cognition Lab"**) featuring 2 detailed architectural environments:
   - **Venue 1: Zurich HB Underground Concourse (Switzerland — Default):** Multi-platform rail concourse with structural pillars, ticket hall, escalators, 4 exit corridors, existing SBB blue directional signage, salient landmarks (Meeting Point Clock, Information Cube, Espresso Bar), and a pre-configured emergency scenario (*Platform 3–4 Escalator Closure*).
   - **Venue 2: Yogyakarta International Airport (YIA) Departure Hall (Indonesia):** Wide-span terminal concourse with check-in islands, security gates, cultural landmark installations, and high-density holiday passenger flow.

## 3. Core Functional Requirements

### Module A: 2026 Spatial HUD & Dual-Venue Architectural Studio
- **F-01 (Auth & 1-Click Demo Login):** Supabase Auth (Email/Password + Google OAuth) + **1-Click Demo Login** (`demo@cognipath.eth`).
- **F-02 (Interactive Architectural Canvas `/dashboard`):**
  - Full-bleed dark blueprint canvas with smooth pan/zoom, layer visibility toggles (`Agents`, `Isovist Gaze Cones`, `Fruin Density Heatmap`, `Cognitive Graph`, `Signage FOV`), playback controls (`Play/Pause`, `Reset`, `1x / 2x / 4x` speed), and Venue Switcher (`Zurich HB` | `Yogyakarta YIA`).
  - Floating bottom telemetry dock displaying live **Evacuated Count (%)**, **Elapsed Time & Projected $T_{95}$**, **Peak Density ($\text{pax/m}^2$)**, **Wrong-Turn / Hesitation Rate (%)**, and **Mean Cognitive Load Index**.

### Module B: Cognitive Wayfinding & Duckham-Kulik Path Comparator
- **F-03 (Metric Shortest Path vs. Cognitively Simplest Path):**
  - Interactive tool where users select an Origin & Destination inside the venue to compute and overlay two distinct routes on the floorplan:
    1. **Metric Shortest Path (Dijkstra):** Minimizes Euclidean distance ($m$), often cutting through complex multi-branch intersections with high angular turn complexity.
 Cognitively Simplest Path (Duckham & Kulik Algorithm): Minimizes Cognitive Instruction Load (weighting turn ambiguity, number of decision branches, and landmark salience visibility), displaying side-by-side metrics (Distance m, Turn Count, Cognitive Load Score 0–10, and Estimated Tourist Traversal Time).

Module C: 60 FPS Helbing Social Force & Raycast Isovist Engine

• F-04 (Heterogeneous Population Configurator):
	• Sliders for Total Pedestrians (100 to 1,000) and demographic mix:
		• Familiar Commuters (%) ($v_0 = 1.45\text{ m/s}$, follows cognitive optimal path directly).
		• Unfamiliar Tourists (%) ($v_0 = 1.15\text{ m/s}$, navigates strictly via 120° Raycast Isovist signage/landmark detection; incurs hesitation delay and potential wrong turns when intersections lack visible cues).
		• Mobility-Impaired / Elderly (%) ($v_0 = 0.85\text{ m/s}$, larger personal comfort radius in Social Force repulsion).
• F-05 (First-Person Agent POV & Working Memory Inspector):
	• Clicking any moving agent on the canvas activates "Follow Agent POV":
		• Renders their real-time 120° Raycast Isovist light cone clipping dynamically against architectural walls and pillars.
		• Opens a sleek floating Cognitive State Card showing the agent's profile, current velocity ($\text{m/s}$), local crowd pressure ($\text{pax/m}^2$), Working Memory Buffer (last 4 perceived landmarks/signs), and current cognitive state (NAVIGATING, SCANNING_SIGNAGE, HESITATING, HERDING).

Module D: Interactive "What-If" Signage Sandbox & Emergency Disruption

• F-06 (Drag-and-Drop Signage & Landmark Optimizer):
	• Users drag new Directional Signage or High-Salience Landmarks from a floating palette onto any intersection on the map, adjust its orientation angle ($0^\circ–360^\circ$) and visibility range, and immediately see the signage's visibility cone on the floorplan.
• F-07 (Emergency Corridor / Escalator Closure Tool):
	• Click any exit gate or corridor barrier to toggle "Block / Emergency Closure", forcing agents to dynamically re-route and revealing bottleneck formation in real time.
• F-08 (A/B Experiment Snapshot & LaTeX/CSV Research Exporter):
	• Save baseline run (e.g., "Baseline: Unmodified Signage") vs. intervention run (e.g., "Intervention: +2 High-Salience Signs at Central Concourse"), displaying a Recharts comparison card of $T_{95}$ Evacuation Time Reduction (%), Wrong-Turn Reduction (%), and Max Crowd Pressure Drop, plus 1-click Copy LaTeX Table.

4. Database Schema (PostgreSQL / Supabase)

1. profiles: id (uuid, FK auth.users), email (text), full_name (text), created_at (timestamptz)
2. venues: id (uuid), code (ZRH_HB | YIA_TERM), name (text), width_meters (double precision), height_meters (double precision), walls_json (jsonb — array of wall segments { x1, y1, x2, y2, thickness }), exits_json (jsonb — array of { id, label, x, y, width, is_blocked }), landmarks_json (jsonb — array of { id, name, x, y, visual_salience, structural_salience }), default_signage_json (jsonb — array of { id, label, target_exit_id, x, y, angle_deg, range_m }), nav_graph_json (jsonb — nodes & edges for Dijkstra vs. Duckham-Kulik pathfinding)
3. experiment_runs: id (uuid), owner_id (uuid, FK profiles), venue_id (uuid, FK), name (text), scenario_tag (BASELINE | INTERVENTION | EMERGENCY_CLOSURE), agent_count (int), commuter_pct (int), tourist_pct (int), elderly_pct (int), custom_signage_json (jsonb), blocked_exits_json (jsonb), metrics_summary (jsonb — t95_seconds, mean_evac_seconds, wrong_turn_rate_pct, peak_density_pax_m2, mean_cognitive_load, density_timeseries), created_at (timestamptz)

5. Phased Execution Roadmap

• Phase 1 (Foundation, 2026 Spatial Glassmorphic Shell, Supabase Schema & Zurich HB / YIA Venue Seeder): Scaffold Next.js 15 + TypeScript + Tailwind + Shadcn UI + Framer Motion, establish the dark midnight architectural canvas & floating glassmorphic HUD theme, execute Supabase SQL migrations + RLS policies, implement Auth + 1-Click Demo Login, and create the detailed architectural seeder for Zurich HB Concourse and Yogyakarta YIA Terminal (walls, pillars, exits, landmarks, signage, navigation graph, and pre-saved baseline/intervention benchmark runs).
• Phase 2 (60 FPS Helbing Social Force, Spatial Grid Hashing & Raycast Isovist Engine): Implement the fixed-timestep pedestrian physics engine (Social Force Model + Spatial Grid Hashing for 60 FPS performance), 120° Raycast Isovist wall-occlusion visibility solver, heterogeneous cognitive agent decision model, and interactive HTML5 Canvas renderer with live Fruin LoS density heatmap and First-Person Agent POV mode.
• Phase 3 (Duckham-Kulik Cognitive Path Comparator & Drag-and-Drop Signage/Closure Sandbox): Implement Metric Shortest Path vs. Duckham-Kulik Simplest-Instruction Pathfinding overlay, interactive drag-and-drop Directional Signage & Landmark placement with orientation rotation, Emergency Exit/Corridor Closure toggle, and Vitest unit tests for Raycast Isovist intersections, Social Force vectors, and cognitive path scoring.
• Phase 4 (A/B Intervention Analytics, LaTeX Research Exporter & Production Deploy): Build the Experiment Snapshot saver & Side-by-Side A/B Comparison Drawer (Recharts $T_{95}$ evacuation & wrong-turn delta charts + 1-click LaTeX table exporter), configure GitHub Actions CI, write README.md with Mermaid cognitive-physics pipeline diagram & equations, and verify clean Vercel deployment.
