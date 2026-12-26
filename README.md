# CogniPath-ETH

How do people who do not know a building find their way out of it? Most evacuation models give everyone a map. In CogniPath-ETH people read signs that are in view, miss the ones that are not, hesitate where nothing helps, and follow each other. Two buildings: the concourse below Zurich main station and the departure level of Yogyakarta International Airport.

![The concourse seen through the eyes of one first-time visitor who has lost the way](docs/zurich.webp)

**Live:** https://cognipath-eth.vercel.app. Press "Open the live demo", no sign-up needed. Then:
- Press play, and 4× to see the end sooner. People who know the building are cyan, first-time visitors violet, slower people amber. Coral means lost.
- Click anyone, or press "See through someone's eyes". The building goes dark except for what this person can see, and a card shows what they remember.
- Choose the scenario with a closed exit. Nobody is told. Watch when they find out.
- Change the crowd with the sliders. With 100% first-time visitors the signs matter most.
- **Edit:** drag a sign or a landmark onto the plan, turn it by its handle, and see at once from where it can be read. Close an exit or a corridor while the crowd is moving.
- **Experiments:** measure your version of the plan on ten crowds, save it, and set two experiments side by side. The table goes into a paper as LaTeX or CSV.
- **Routes:** press two places and compare the shortest way with the one that is easiest to describe.

**Status: complete.** All four phases of the specification are in place.

**How far to trust it.** The plans are schematics after the real buildings, not surveys. The model rests on published relations and on assumptions that are listed below, and it has not been validated against an observed evacuation. Use it to compare designs with each other, never as a safety assessment. An independent project, not affiliated with ETH Zurich, SBB or the airport.

## Results

1,000 people, mean ± standard deviation. Simulation: 10 crowds per scenario. Graph model: 30. T95 is the time until 95% have left.

| Building | Scenario | T95, simulation | T95, graph model | Wrong turns, simulation | Wrong turns, graph model | Peak density, simulation |
|---|---|---|---|---|---|---|
| Zurich HB | Baseline | 111 ± 2 s | 128 ± 3 s | 1.9 ± 0.3% | 3.7 ± 0.6% | 1.6 ± 0.0 /m² |
| Zurich HB | Two more signs | 109 ± 3 s | 109 ± 2 s | 0.7 ± 0.2% | 1.4 ± 0.5% | 1.7 ± 0.1 /m² |
| Zurich HB | Escalator 3–4 closed | 192 ± 13 s | 162 ± 4 s | 18.8 ± 1.1% | 19.7 ± 1.5% | 2.0 ± 0.0 /m² |
| Yogyakarta YIA | Baseline | 148 ± 6 s | 160 ± 4 s | 6.7 ± 0.8% | 10.7 ± 0.8% | 1.5 ± 0.1 /m² |
| Yogyakarta YIA | Two more signs | 130 ± 5 s | 128 ± 3 s | 5.4 ± 0.7% | 8.9 ± 0.8% | 1.5 ± 0.1 /m² |
| Yogyakarta YIA | Doors 2 and 3 closed | 233 ± 10 s | 240 ± 10 s | 16.3 ± 0.8% | 20.0 ± 1.3% | 1.7 ± 0.1 /m² |

- **Yogyakarta:** both models find that two signs in front of security shorten the evacuation.
- **Zurich:** they disagree. On the same ten crowds the simulation finds a gain of 2.3 s (95% interval 0.4 to 4.3 s), the graph model one of 19 s. The signs cut wrong turns by more than half in both, but only the graph model turns that into a much shorter T95. In the simulation, once the signs hang, the last 5% inside are mostly slow walkers, whom no sign makes faster.
- **Closures** cost the most time in both models and both buildings.

A wrong turn leads to a closed exit or away from the exit a visitor is looking for. For people who know the building, having to turn back counts.

## How it fits together

```mermaid
flowchart LR
  P[Plan as code<br/>walls, exits, signs, landmarks] --> C{Soundness check<br/>closed shell, no path through a wall}
  C --> V[Line of sight<br/>ray against wall segments]
  C --> G[Navigation graph]
  V --> K[Cognition<br/>signs in view, memory, hesitation, herding]
  G --> K
  G --> S[Instruction complexity<br/>Duckham and Kulik]
  S --> K
  K --> M[Movement<br/>density slows, doors queue]
  M --> B[Graph model<br/>30 crowds per scenario]
  V --> E[Simulation, 62.5 steps a second<br/>social forces, isovists, working memory]
  S --> E
  P --> F[Distance fields<br/>around all obstacles]
  F --> E
  E --> X{Do the two models agree?}
  B --> X
  E --> H
  B -->|seeder| D[(PostgreSQL<br/>row-level security)]
  P -->|seeder| D
  D --> H[Studio<br/>canvas and panels]
```

## The simulation

Everyone is a body with a position, a gaze and a memory. The code is in `src/lib/sim`.

**Forces.** After [Helbing, Farkas and Vicsek (2000)](https://doi.org/10.1038/35035023), with their parameters: $m = 80$ kg, $\tau = 0.5$ s, $A = 2000$ N, $B = 0.08$ m, $k = 1.2\cdot10^5$ kg/s², $\kappa = 2.4\cdot10^5$ kg/(m s), radii of 0.25 to 0.35 m.

$$m_i \frac{d\mathbf v_i}{dt} = m_i\frac{v_i^0\mathbf e_i - \mathbf v_i}{\tau} + \sum_{j\ne i}\mathbf f_{ij} + \sum_W \mathbf f_{iW}$$

$$\mathbf f_{ij} = \left[w_{ij} A\, e^{(r_{ij}-d_{ij})/B} + k\,g(r_{ij}-d_{ij})\right]\mathbf n_{ij} + \kappa\, g(r_{ij}-d_{ij})\,\Delta v^t_{ji}\,\mathbf t_{ij}$$

$g(z)$ is $z$ when bodies touch and 0 otherwise. Ours: a weight $w$ from 1 for what is ahead to 0.5 for what is behind, 5 cm of extra room for slower people, and a cap on friction and overlap so that a fixed step of 0.016 s stays stable. Neighbours come from a spatial hash with cells of 2 m, so the cost grows with the number of people and not with its square.

**Isovist.** What a person sees is a cone of 120° around their gaze, cut off by the nearest wall on every ray: $d(\theta) = \min_W t_W(\theta)$, where $t_W$ solves $\mathbf x + t\,\mathbf u(\theta) \in W$. Signs, exits and landmarks count only inside it.

**Memory.** The last four signs or landmarks. A place is recognised, and a way already tried is avoided, only where a landmark is in view. That is what landmarks do here.

**States.** Not reacted yet, walking, reading a sign, looking around, following the crowd. The rules for deciding are those of the graph model below, with two differences: people may look around once before they set off, and a bend without a branch is not a decision.

**Ways.** The direction to walk is the gradient of a distance field that solves $|\nabla d| = 1$ on a grid of 0.5 m around all obstacles.

**Density** is measured with the kernel of [Helbing, Johansson and Al-Abideen (2007)](https://doi.org/10.1103/PhysRevE.75.046109), $\rho(\mathbf x) = \sum_j \frac{1}{\pi R^2} e^{-\lVert \mathbf x_j - \mathbf x\rVert^2/R^2}$ with $R = 1$ m.

**Checked by tests:** free walking speed, the flow through a 3 m door (between 0.9 and 1.9 people per second and metre), the hash against comparing everyone with everyone, nobody outside the building, nobody through a closed exit, and the same crowd for the same seed.

**Closures.** An exit or corridor can be shut or opened at any moment. A barrier stops bodies but not eyes, and nobody is told. Whoever sees it from up to 25 m remembers it, turns back and plans around it. Corridors are found from the plan itself: only a line from wall to wall counts, because in an open hall people would walk around a barrier. The app refuses a closure that would lock anyone in, and does not count escalators as a way out for everyone. The code is in `src/lib/closures.ts`.

## The two routes

![Shortest and simplest way from Halle Löwenstrasse to Landesmuseum](docs/routes.webp)

`src/lib/routes.ts` compares two ways between any two places:

$$P_\text{short} = \arg\min_P \sum_{e\in P} \ell_e, \qquad P_\text{simple} = \arg\min_P \sum_{(e,e')\in P} w(e,e')\,(1 - 0.5\,s_v)$$

$w$ is the number of slots that the instruction for going from way $e$ to way $e'$ needs, as in the table [below](#the-graph-model). It depends on where one comes from, so the search runs over pairs of ways and not over places, as in Duckham and Kulik. $s_v$ is the salience of the strongest landmark in view from the junction $v$, and only applies to turns. That relief is ours, and so is the scale of the load, $10\,S/(S+20)$ for $S$ slots.

| | Pairs of places | The two ways differ | Extra length of the simplest way, mean over all pairs |
|---|---|---|---|
| Zurich HB | 600 | 167 | 3.7% |
| Yogyakarta YIA | 552 | 141 | 1.5% |

The time for a first visit is walking at 1.15 m/s plus a stop at each junction where no sign points the right way. The simplest way is not always the faster one.

## Experiments

![A closed passage against the baseline](docs/experiments.webp)

One crowd is an anecdote, so an experiment runs 5, 10 or 20 of them, on as many threads as the device can spare. Every experiment uses the same seeds. Two experiments with the same number of people in the same mix and the same number of crowds therefore differ in the building and not in who happened to be there, and each crowd is compared with itself:

$$\bar d \pm t_{0.975,\,n-1}\,\frac{s_d}{\sqrt n},\qquad d_k = y_k^B - y_k^A$$

Otherwise the interval is Welch's. When it contains zero, the app says "within chance". If one crowd never gets out within 20 minutes, there is no T95 instead of a flattering mean. The interval tells how sure the simulation is of its own answer, not how close it is to a real evacuation. The code is in `src/lib/experiment`.

In the demo account, what a visitor saves is hidden from the others and deleted after a day.

## The graph model

A second, simpler opinion. People are individuals, but they move along the edges of the navigation graph and not freely on the floor. There are no body forces. That makes it quick and easy to check. The code is in `src/lib/benchmark/model.ts`.

**Seeing.** A sign $s$ helps someone at $x$ who looks towards $h$ when all of this holds:

$$\lVert x - s\rVert \le r_s,\qquad \angle(n_s,\, x - s) \le 70^\circ,\qquad \angle(h,\, s - x) \le 60^\circ,\qquad \overline{xs} \cap \text{walls} = \varnothing$$

Counters block feet but not eyes. An exit is recognised without a sign from 25 m.

**Not seeing.** Without a cue, a first-time visitor stops for $1.5 + 0.8\,(d-1)$ seconds, ±30%, at a junction of degree $d$, and looks all around. If that does not help, they follow the largest stream with probability 0.4, and otherwise pick a way at random, less often one they have already tried. What a sign said is remembered for one more junction.

**Knowing.** People who know the building minimise metres plus effort, $\sum \ell_e + 3\,\text{m} \cdot \sum w$, where $w$ is the number of slots an instruction needs in [Duckham and Kulik (2003)](https://doi.org/10.1007/978-3-540-39923-0_12), after Mark (1986):

| Movement | Slots |
|---|---|
| Straight on | 1 |
| A bend without a junction | 4 |
| A turn at a T-junction | 6 |
| A turn at any other junction of degree $d$ | $5 + d$ |

The paper does not say up to what angle a way counts as straight. Here it is 30°. Closed exits are announced to nobody. People find out when they see them.

**Walking.** Speed falls with density after Weidmann (1993), counted in cells of about 4 m:

$$v(\rho) = v_0\left(1 - e^{-1.913\,(1/\rho - 1/5.4)}\right)$$

A door lets 1.3 people through per second and metre. Published values run from 1.2 to 1.6 ([Seyfried et al.](https://arxiv.org/abs/physics/0702004)).

**Cognitive load.** The slots of each decision, halved when a sign, an exit in sight or knowledge guides it, capped at 10, and averaged first over a person's decisions and then over people. It is an index for comparing scenarios, not a psychological measurement. It is a mean per decision: a closure that adds many guided decisions can lower it.

**Assumed, without a source:** the shares and habits of the crowd, reaction within 30 seconds, all times and probabilities of hesitation and herding, 3 m per slot, the sight distances, and that slower people know the building and avoid escalators.

**Known limits of the graph model.** Density is a mean over a cell, so it is too low directly at a door. Nobody overtakes or evades. Landmarks do not matter.

## The plans

| | Real | Assumed |
|---|---|---|
| Zurich HB | The halls (Landesmuseum, Bahnhofplatz, Löwenstrasse), names of passages and streets, the Züri Fountain | All measures, how the halls are arranged, pillars, signs, the closure scenario, the Information Cube and the espresso bar |
| Yogyakarta YIA | Three check-in islands, the artworks Bedaya Kinjeng Wesi, Hamemayu Hayuningrat, Jogja on the Move and Among Bocah | All measures, doors, positions, signs |

Coordinates are metres from the north-west corner, x to the east and y to the south. Angles are clockwise from east.

## Data model

| Table | What it holds |
|---|---|
| `venues` | A building: walls, floors, exits, landmarks, signs and the navigation graph. Everyone signed in reads it, only the seeder writes it |
| `experiment_runs` | A run: population, added signs and landmarks, closed exits and corridors, results crowd by crowd, and which model made them. The six benchmarks belong to nobody |
| `profiles` | Name and email |

The app reads through Supabase's Data API with the token of whoever is signed in, and row-level security decides what that person gets. So the deployment holds no database password and no service key: everything in `src/lib/config.ts` is public by design, the password of the demo account included. Visitors of the demo share that account, and the policies keep them out of each other's work. If the database does not answer, the studio opens with the plans that ship with the app, and says so.

## Different from the spec

| Spec | Here | Why |
|---|---|---|
| Tables in `public` | A schema of their own, `cognipath` | The Supabase project is shared with other apps |
| `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL` | Not needed to deploy | The Data API and row-level security do the work. Drizzle is used by the seeder and the tests |
| Next.js 15 | Next.js 16 | The current stable version, within "15+" |
| Click a corridor or exit to close it | Click it, then press "Close it now", or use the switches under Edit | A slip on the plan would otherwise change a running experiment |
| One engine | Two models of the same evacuation | Where they disagree, a result hangs on the way of modelling, and that is worth knowing |
| An A/B snapshot of one run | A comparison over many crowds with a confidence interval | One lucky crowd proves nothing |
| Venue columns as listed | Also `place`, `spaces_json` and `dataset_version`, and in runs `custom_landmarks_json` and `barred_corridors_json` | Floors and their names have to be drawn, and the seeder has to know what to replace |

## Run it yourself

You need Node.js 22, and PostgreSQL 16 or later for the tests.

```bash
npm install
npm run dev                   # opens with the public demo project
npm test                      # against a throwaway database built from the real migrations
npm run benchmarks            # the graph model again
npm run cross-check           # the simulation again, about five minutes
```

For a Supabase project of your own: run the files in `supabase/migrations` in order, run `DATABASE_URL=… npm run seed` as the owner of the database, and put the address and the publishable key of the project into the environment.

| Variable | Needed | What for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | for a project of your own | Both are public |
| `APP_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN` | no | A domain of your own, Google sign-in |
| `DATABASE_URL` | only for `npm run seed` | The app never reads it |

## Author and use of AI

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app), on [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380).

Andi Bachdar DD defined the research question, the specification and the scope, and is responsible for the results. The code was written with an AI coding assistant (Claude) and checked with automated tests.
