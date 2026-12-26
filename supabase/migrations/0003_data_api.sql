-- The app reads and writes through Supabase's Data API, with the token of whoever is signed in. That way the deployment holds no
-- database password and no service key. The two roles of 0002 are not needed any more: Supabase's own "authenticated" role takes the
-- place of cognipath_member, and seeding is done by the owner of the database.

-- Who is asking, from the signed token.
create or replace function cognipath_private.uid() returns uuid language sql stable set search_path = '' as $$
  select auth.uid()
$$;
-- Which visitor of the shared demo account this is. Null for everyone else.
create or replace function cognipath_private.visit() returns text language sql stable set search_path = '' as $$
  select case when auth.jwt() -> 'app_metadata' ->> 'app' = 'cognipath' and auth.jwt() -> 'app_metadata' ->> 'demo' = 'true'
    then coalesce(auth.jwt() ->> 'session_id', 'shared') end
$$;

do $$ declare t text; begin
  foreach t in array array['profiles', 'venues', 'experiment_runs'] loop
    execute format('drop policy server_all on cognipath.%I', t);
    execute format('revoke all on cognipath.%I from cognipath_app, cognipath_member', t);
  end loop;
end $$;
drop function cognipath_private.hit_rate_limit(text, integer, integer);
drop function cognipath_private.ensure_profile(uuid, text, text);
drop table cognipath_private.rate_limits;

alter policy own_read on cognipath.profiles to authenticated;
alter policy own_update on cognipath.profiles to authenticated;
create policy own_insert on cognipath.profiles for insert to authenticated with check (id = (select cognipath_private.uid()));
alter policy member_read on cognipath.venues to authenticated;
alter policy member_read on cognipath.experiment_runs to authenticated;
alter policy own_insert on cognipath.experiment_runs to authenticated;
alter policy own_update on cognipath.experiment_runs to authenticated;
alter policy own_delete on cognipath.experiment_runs to authenticated;

revoke all on function cognipath_private.uid(), cognipath_private.visit(), cognipath_private.readable(uuid, text, boolean), cognipath_private.writable(uuid, text, boolean) from cognipath_app, cognipath_member;
revoke all on schema cognipath, cognipath_private from cognipath_app, cognipath_member;
revoke cognipath_member from cognipath_app;
drop role cognipath_app;
drop role cognipath_member;

grant usage on schema cognipath, cognipath_private to authenticated;
grant execute on function cognipath_private.uid(), cognipath_private.visit(), cognipath_private.readable(uuid, text, boolean), cognipath_private.writable(uuid, text, boolean) to authenticated;
grant select, insert (id, email, full_name), update (full_name) on cognipath.profiles to authenticated;
grant select on cognipath.venues to authenticated;
grant select, delete, update (name, description) on cognipath.experiment_runs to authenticated;
grant insert (id, owner_id, venue_id, name, description, scenario_tag, engine, agent_count, commuter_pct, tourist_pct, elderly_pct, custom_signage_json, blocked_exits_json, metrics_summary, session_key) on cognipath.experiment_runs to authenticated;

-- The password of the demo account is public, so its visitors must not be able to change its name either.
create or replace function cognipath_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'cognipath' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or new.raw_user_meta_data is distinct from old.raw_user_meta_data
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;

-- The one call behind the studio: makes the caller's profile on the first visit, and returns the building with its benchmarks.
-- It lives in "public" because that is the schema the Data API serves. It runs with the caller's own rights, so the policies apply.
create function public.cognipath_studio(p_code text) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  me     uuid := auth.uid();
  email  text := coalesce(auth.jwt() ->> 'email', '');
  meta   jsonb := auth.jwt() -> 'user_metadata';
  result jsonb;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into cognipath.profiles (id, email, full_name)
  values (me, lower(email), left(coalesce(nullif(trim(meta ->> 'full_name'), ''), nullif(trim(meta ->> 'name'), ''), nullif(split_part(email, '@', 1), ''), 'Researcher'), 80))
  on conflict (id) do nothing;

  select jsonb_build_object(
    'name', (select p.full_name from cognipath.profiles p where p.id = me),
    'venue', jsonb_build_object('id', v.id, 'code', v.code, 'name', v.name, 'place', v.place, 'widthMeters', v.width_meters, 'heightMeters', v.height_meters,
      'walls', v.walls_json, 'spaces', v.spaces_json, 'exits', v.exits_json, 'landmarks', v.landmarks_json, 'signage', v.default_signage_json, 'graph', v.nav_graph_json),
    'runs', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'description', r.description, 'tag', r.scenario_tag, 'agents', r.agent_count,
      'commuter', r.commuter_pct, 'tourist', r.tourist_pct, 'elderly', r.elderly_pct, 'signs', r.custom_signage_json, 'blocked', r.blocked_exits_json, 'metrics', r.metrics_summary)
      order by array_position(array['BASELINE', 'INTERVENTION', 'EMERGENCY_CLOSURE'], r.scenario_tag)), '[]') from cognipath.experiment_runs r where r.venue_id = v.id and r.is_benchmark))
  into result from cognipath.venues v where v.code = p_code;
  return result;
end $$;
revoke execute on function public.cognipath_studio(text) from public, anon;
grant execute on function public.cognipath_studio(text) to authenticated;
