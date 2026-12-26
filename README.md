# CogniPath-ETH

How do people who do not know a building find their way out of it? Most evacuation models give everyone a map. In CogniPath-ETH people read signs that are in view, miss the ones that are not, hesitate where nothing helps, and follow each other. Two buildings: the concourse below Zurich main station and the departure level of Yogyakarta International Airport.

![The Zurich concourse with two added signs, and what they change](docs/zurich.webp)

**Status: phase 1 of 4.** In place: both plans, the database with row-level security, sign-in and the demo, the studio with its canvas, and benchmarks from a reference model. Next: moving agents (Social Force, isovist, agent view), then the path comparator and the sign editor, then saved experiments and the LaTeX export.

**How far to trust it.** The plans are schematics after the real buildings, not surveys. The model rests on published relations and on assumptions that are listed below, and it has not been validated against an observed evacuation. Use it to compare designs with each other, never as a safety assessment. An independent project, not affiliated with ETH Zurich, SBB or the airport.

## Benchmarks

1,000 people, mean ± standard deviation over 30 simulated crowds. The three scenarios of a building use the same 30 seeds.

| Building | Scenario | T95 | Wrong turns | Stopped to look | Peak density |
|---|---|---|---|---|---|
| Zurich HB | Baseline | 128 ± 3 s | 3.7 ± 0.6% | 27.0 ± 1.1% | 1.12 ± 0.13 /m² |
| Zurich HB | Two more signs | 109 ± 2 s | 1.4 ± 0.5% | 23.3 ± 0.9% | 1.23 ± 0.14 /m² |
| Zurich HB | Escalator 3–4 closed | 162 ± 4 s | 19.7 ± 1.5% | 28.6 ± 1.0% | 2.02 ± 0.45 /m² |
| Yogyakarta YIA | Baseline | 160 ± 4 s | 10.7 ± 0.8% | 34.3 ± 1.1% | 1.01 ± 0.12 /m² |
| Yogyakarta YIA | Two more signs | 128 ± 3 s | 8.9 ± 0.8% | 27.3 ± 1.4% | 1.12 ± 0.12 /m² |
| Yogyakarta YIA | Doors 2 and 3 closed | 240 ± 10 s | 20.0 ± 1.3% | 41.6 ± 0.8% | 0.84 ± 0.09 /m² |

T95 is the time until 95% have left. A wrong turn leads to a closed exit or away from the exit a visitor is looking for. For people who know the building, having to turn back counts. The added signs shorten T95 in both buildings, and in both they raise the peak density slightly. With every exit open only first-time visitors can take a wrong turn, so compare that rate with their share of the crowd: 40% in Zurich and 50% in Yogyakarta.

`npm run benchmarks` writes the same file again, and CI fails if it does not.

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
  M --> B[Benchmarks<br/>30 crowds per scenario]
  B -->|seeder| D[(PostgreSQL<br/>row-level security)]
  P -->|seeder| D
  D --> H[Studio<br/>canvas and panels]
```

## The reference model

People are individuals, but they move along the edges of the navigation graph and not freely on the floor. There are no body forces. That makes the model quick and easy to check. It gives the numbers until the microscopic engine of phase 2 exists, and a second opinion on that engine afterwards. The code is in `src/lib/benchmark/model.ts`.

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

**Known limits.** Density is a mean over a cell, so it is too low directly at a door. Nobody overtakes or evades. Landmarks are on the plan but do not guide anyone yet.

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
| `experiment_runs` | A run: population, added signs, closed exits, results, and which model made them. The six benchmarks belong to nobody |
| `profiles` | Name and email |

The server connects as `cognipath_app` and switches to `cognipath_member` for each signed-in person. Row-level security filters every query. Visitors of the demo share one account, and the same policies keep them out of each other's work.

## Different from the spec

| Spec | Here | Why |
|---|---|---|
| Tables in `public` | A schema of their own, `cognipath` | The Supabase project is shared with other apps |
| `SUPABASE_SERVICE_ROLE_KEY` | Not used | That key skips row-level security, for every app in the project |
| Next.js 15 | Next.js 16 | The current stable version, within "15+" |
| Pre-saved benchmark runs before the engine exists | Computed with a simpler reference model, marked `GRAPH_REFERENCE` | Numbers without a computation behind them would be invented |
| Venue columns as listed | Also `place`, `spaces_json` and `dataset_version` | Floors and their names have to be drawn, and the seeder has to know what to replace |

## Run it yourself

You need Node.js 22, PostgreSQL 16 or later for the tests, and a Supabase project for the app.

```bash
npm install
npm run setup -- https://<project-ref>.supabase.co <publishable key>
npm run dev
npm test                      # against a throwaway database built from the real migrations
```

1. In the Supabase SQL editor, run the files in `supabase/migrations` in order.
2. `npm run setup` makes two random passwords on your computer. It writes them to `.env.local`, and their hashes to `supabase/setup.local.sql`. Run that file in the SQL editor as well. Neither file is committed.
3. Open `/api/health`. It says whether the app reaches the database in the right role.
4. Press "Open the live demo". The first time, that fills in both buildings if they are missing.

| Variable | Needed | What for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Sign-in |
| `DATABASE_URL` | yes | The `cognipath_app` role, through the transaction pooler |
| `DEMO_PASSWORD` | for the demo | The shared demo account |
| `APP_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN` | no | A domain of your own, Google sign-in |

## Author and use of AI

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app), on [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380).

Andi Bachdar DD defined the research question, the specification and the scope, and is responsible for the results. The code was written with an AI coding assistant (Claude) and checked with automated tests.
