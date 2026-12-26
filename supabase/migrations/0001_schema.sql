-- CogniPath-ETH lives in its own two schemas, so it can share a Supabase project with other apps.
--   cognipath          what the app reads and writes
--   cognipath_private  helpers and server-only data
create schema cognipath;
create schema cognipath_private;

create table cognipath.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text not null check (length(full_name) between 1 and 80),
  created_at timestamptz not null default now()
);

-- The buildings. Everyone who is signed in reads them, only the seeder writes them.
-- Metres; x runs east, y runs south from the north-west corner. The shape of each list is in src/lib/venue/types.ts.
create table cognipath.venues (
  id                   uuid primary key default gen_random_uuid(),
  code                 text not null unique check (code in ('ZRH_HB', 'YIA_TERM')),
  name                 text not null check (length(name) between 2 and 120),
  place                text not null check (length(place) between 2 and 120),
  width_meters         double precision not null check (width_meters > 0 and width_meters <= 1000),
  height_meters        double precision not null check (height_meters > 0 and height_meters <= 1000),
  walls_json           jsonb not null check (jsonb_typeof(walls_json) = 'array' and jsonb_array_length(walls_json) >= 4),
  spaces_json          jsonb not null check (jsonb_typeof(spaces_json) = 'array'),
  exits_json           jsonb not null check (jsonb_typeof(exits_json) = 'array' and jsonb_array_length(exits_json) >= 1),
  landmarks_json       jsonb not null check (jsonb_typeof(landmarks_json) = 'array'),
  default_signage_json jsonb not null check (jsonb_typeof(default_signage_json) = 'array'),
  nav_graph_json       jsonb not null check (nav_graph_json ?& array['nodes', 'edges']),
  -- Which build of the plans and benchmarks is in the database. The seeder replaces older ones.
  dataset_version      integer not null check (dataset_version > 0)
);

create table cognipath.experiment_runs (
  id                  uuid primary key default gen_random_uuid(),
  -- Null for the built-in benchmarks, which belong to nobody.
  owner_id            uuid references cognipath.profiles (id) on delete cascade,
  venue_id            uuid not null references cognipath.venues (id) on delete cascade,
  name                text not null check (length(name) between 2 and 120),
  description         text not null default '' check (length(description) <= 500),
  scenario_tag        text not null check (scenario_tag in ('BASELINE', 'INTERVENTION', 'EMERGENCY_CLOSURE')),
  -- Which model made the numbers. Results of different models are never compared as if they were one.
  engine              text not null check (engine in ('GRAPH_REFERENCE', 'SOCIAL_FORCE')),
  agent_count         integer not null check (agent_count between 100 and 1500),
  commuter_pct        integer not null check (commuter_pct between 0 and 100),
  tourist_pct         integer not null check (tourist_pct between 0 and 100),
  elderly_pct         integer not null check (elderly_pct between 0 and 100),
  custom_signage_json jsonb not null default '[]' check (jsonb_typeof(custom_signage_json) = 'array'),
  blocked_exits_json  jsonb not null default '[]' check (jsonb_typeof(blocked_exits_json) = 'array'),
  metrics_summary     jsonb not null check (metrics_summary ?& array['t95_seconds', 'mean_evac_seconds', 'wrong_turn_rate_pct', 'peak_density_pax_m2', 'mean_cognitive_load', 'density_timeseries']),
  is_benchmark        boolean not null default false,
  -- Which visitor of the shared demo account made it. Null for everyone else.
  session_key         text check (length(session_key) between 1 and 80),
  created_at          timestamptz not null default now(),
  check (commuter_pct + tourist_pct + elderly_pct = 100),
  check (is_benchmark = (owner_id is null)),
  check (not (is_benchmark and session_key is not null)),
  check (octet_length(metrics_summary::text) <= 200000 and octet_length(custom_signage_json::text) <= 50000 and octet_length(blocked_exits_json::text) <= 5000)
);
create unique index experiment_runs_one_benchmark_per_scenario on cognipath.experiment_runs (venue_id, scenario_tag) where is_benchmark;
create index experiment_runs_owner on cognipath.experiment_runs (owner_id, created_at desc);
create index experiment_runs_venue on cognipath.experiment_runs (venue_id);

create table cognipath_private.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (key, window_start)
);
