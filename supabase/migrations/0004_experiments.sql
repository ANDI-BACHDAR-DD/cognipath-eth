-- Saving, listing and deleting experiments. Only adds: nothing that exists is changed or removed.
-- Closed corridors and added landmarks are part of a scenario too.
alter table cognipath.experiment_runs
  add column custom_landmarks_json jsonb not null default '[]' check (jsonb_typeof(custom_landmarks_json) = 'array' and octet_length(custom_landmarks_json::text) <= 20000),
  add column barred_corridors_json jsonb not null default '[]' check (jsonb_typeof(barred_corridors_json) = 'array' and octet_length(barred_corridors_json::text) <= 5000);
grant insert (custom_landmarks_json, barred_corridors_json) on cognipath.experiment_runs to authenticated;

-- The demo account is open to everyone, so what its visitors save is kept for a day, and at most the newest 300 of all visitors.
-- Runs with the owner's rights, because one visitor cannot see the runs of another. It only ever touches the demo account's own.
create function cognipath_private.tidy_demo() returns void language sql security definer set search_path = '' as $$
  delete from cognipath.experiment_runs r
  where cognipath_private.visit() is not null and r.owner_id = cognipath_private.uid() and r.session_key is not null
    and (r.created_at < now() - interval '1 day'
      or r.id in (select o.id from cognipath.experiment_runs o where o.owner_id = cognipath_private.uid() order by o.created_at desc offset 299));
$$;
revoke execute on function cognipath_private.tidy_demo() from public, anon;
grant execute on function cognipath_private.tidy_demo() to authenticated;

create function cognipath_private.as_experiment(r cognipath.experiment_runs) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'name', r.name, 'tag', r.scenario_tag, 'agents', r.agent_count, 'commuter', r.commuter_pct, 'tourist', r.tourist_pct, 'elderly', r.elderly_pct,
    'signs', r.custom_signage_json, 'landmarks', r.custom_landmarks_json, 'blocked', r.blocked_exits_json, 'barred', r.barred_corridors_json, 'metrics', r.metrics_summary, 'createdAt', r.created_at)
$$;
revoke execute on function cognipath_private.as_experiment(cognipath.experiment_runs) from public, anon;
grant execute on function cognipath_private.as_experiment(cognipath.experiment_runs) to authenticated;

-- What the caller saved for one building, the newest first. Row-level security leaves out everyone else's.
create function public.cognipath_experiments(p_code text) returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(cognipath_private.as_experiment(r) order by r.created_at desc), '[]')
  from cognipath.experiment_runs r join cognipath.venues v on v.id = r.venue_id
  where v.code = p_code and not r.is_benchmark and r.engine = 'SOCIAL_FORCE'
$$;

create function public.cognipath_save_experiment(p_code text, p_run jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  me    uuid := cognipath_private.uid();
  saved cognipath.experiment_runs;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if octet_length(p_run::text) > 80000 then raise exception 'This experiment is too large' using errcode = '54000'; end if;
  perform cognipath_private.tidy_demo();
  if (select count(*) from cognipath.experiment_runs r where not r.is_benchmark) >= 60 then raise exception 'There is room for 60 experiments' using errcode = '53400'; end if;
  insert into cognipath.experiment_runs (owner_id, session_key, venue_id, engine, name, scenario_tag, agent_count, commuter_pct, tourist_pct, elderly_pct,
    custom_signage_json, custom_landmarks_json, blocked_exits_json, barred_corridors_json, metrics_summary)
  select me, cognipath_private.visit(), v.id, 'SOCIAL_FORCE', p_run ->> 'name', p_run ->> 'tag', (p_run ->> 'agents')::integer, (p_run ->> 'commuter')::integer, (p_run ->> 'tourist')::integer, (p_run ->> 'elderly')::integer,
    p_run -> 'signs', p_run -> 'landmarks', p_run -> 'blocked', p_run -> 'barred', p_run -> 'metrics'
  from cognipath.venues v where v.code = p_code
  returning * into saved;
  if saved.id is null then raise exception 'No such building' using errcode = '22023'; end if;
  return cognipath_private.as_experiment(saved);
end $$;

create function public.cognipath_delete_experiment(p_id uuid) returns boolean language sql security invoker set search_path = '' as $$
  with gone as (delete from cognipath.experiment_runs r where r.id = p_id and not r.is_benchmark returning 1) select exists (select from gone)
$$;

revoke execute on function public.cognipath_experiments(text), public.cognipath_save_experiment(text, jsonb), public.cognipath_delete_experiment(uuid) from public, anon;
grant execute on function public.cognipath_experiments(text), public.cognipath_save_experiment(text, jsonb), public.cognipath_delete_experiment(uuid) to authenticated;
