-- Access model:
--   cognipath_app     the server's login role: sign-in and the seeder.
--   cognipath_member  no login. The server switches to it (SET LOCAL ROLE) for every query made for a signed-in user, and
--                     row-level security limits it to that person's own runs, the benchmarks and the buildings.
--   anon, authenticated  Supabase's browser roles get nothing here.
do $$ begin
  if not exists (select from pg_roles where rolname = 'cognipath_member') then create role cognipath_member nologin; end if;
  if not exists (select from pg_roles where rolname = 'cognipath_app') then create role cognipath_app login noinherit; end if;
end $$;
grant cognipath_member to cognipath_app;

revoke all on schema cognipath, cognipath_private from public;
grant usage on schema cognipath, cognipath_private to cognipath_app, cognipath_member;

-- Who is asking. Both settings are made by the server, inside the transaction.
create function cognipath_private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
create function cognipath_private.visit() returns text language sql stable set search_path = '' as $$
  select nullif(current_setting('app.session_key', true), '')
$$;

-- The two rules behind the policies on runs. Read: the benchmarks, your own, and in the demo account only what this visitor made.
-- Write: your own, without the benchmarks, and only with this visitor's mark on it.
create function cognipath_private.readable(p_owner uuid, p_session text, p_benchmark boolean) returns boolean language sql stable set search_path = '' as $$
  select cognipath_private.uid() is not null and (p_benchmark or (p_owner = cognipath_private.uid() and p_session is not distinct from cognipath_private.visit()))
$$;
create function cognipath_private.writable(p_owner uuid, p_session text, p_benchmark boolean) returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_owner = cognipath_private.uid(), false) and not p_benchmark and p_session is not distinct from cognipath_private.visit()
$$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'cognipath' loop
    execute format('alter table cognipath.%I enable row level security', t);
    execute format('grant select, insert, update, delete on cognipath.%I to cognipath_app', t);
    execute format('create policy server_all on cognipath.%I for all to cognipath_app using (true) with check (true)', t);
  end loop;
end $$;
alter table cognipath_private.rate_limits enable row level security;

grant select, update (full_name) on cognipath.profiles to cognipath_member;
create policy own_read on cognipath.profiles for select to cognipath_member using (id = (select cognipath_private.uid()));
-- The demo account is shared, so a visitor cannot rename it for the next one.
create policy own_update on cognipath.profiles for update to cognipath_member
  using (id = (select cognipath_private.uid()) and (select cognipath_private.visit()) is null) with check (id = (select cognipath_private.uid()));

-- The buildings are the same for everyone: read, never write. Added signs and closed exits belong to a run, not here.
grant select on cognipath.venues to cognipath_member;
create policy member_read on cognipath.venues for select to cognipath_member using ((select cognipath_private.uid()) is not null);

-- is_benchmark is in no grant, so only the server can set it. A run is a record of what was measured: its name and description may
-- change, the rest may not.
grant select, delete, update (name, description) on cognipath.experiment_runs to cognipath_member;
grant insert (id, owner_id, venue_id, name, description, scenario_tag, engine, agent_count, commuter_pct, tourist_pct, elderly_pct, custom_signage_json, blocked_exits_json, metrics_summary, session_key) on cognipath.experiment_runs to cognipath_member;
create policy member_read on cognipath.experiment_runs for select to cognipath_member using (cognipath_private.readable(owner_id, session_key, is_benchmark));
create policy own_insert on cognipath.experiment_runs for insert to cognipath_member with check (cognipath_private.writable(owner_id, session_key, is_benchmark));
create policy own_update on cognipath.experiment_runs for update to cognipath_member
  using (cognipath_private.writable(owner_id, session_key, is_benchmark)) with check (cognipath_private.writable(owner_id, session_key, is_benchmark));
create policy own_delete on cognipath.experiment_runs for delete to cognipath_member using (cognipath_private.writable(owner_id, session_key, is_benchmark));

-- Counts one hit and says whether the caller is still within the limit.
create function cognipath_private.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  delete from cognipath_private.rate_limits where window_start < now() - interval '1 day';
  insert into cognipath_private.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits <= p_limit;
$$;

-- Makes the profile on the first visit. Auth is shared with other apps, so there is no sign-up trigger.
create function cognipath_private.ensure_profile(p_user uuid, p_email text, p_name text) returns void
language sql security definer set search_path = '' as $$
  insert into cognipath.profiles (id, email, full_name)
  values (p_user, lower(p_email), left(coalesce(nullif(trim(p_name), ''), split_part(p_email, '@', 1)), 80))
  on conflict (id) do nothing;
$$;

-- Everyone who presses the demo button shares one account. Without this, a visitor could change its password or email and lock
-- out the next one.
create function cognipath_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'cognipath' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger cognipath_protect_demo_user before update on auth.users
  for each row execute function cognipath_private.protect_demo_user();

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema cognipath_private, cognipath from public;
grant execute on function cognipath_private.uid(), cognipath_private.visit(), cognipath_private.readable(uuid, text, boolean), cognipath_private.writable(uuid, text, boolean) to cognipath_app, cognipath_member;
grant execute on function cognipath_private.hit_rate_limit(text, integer, integer), cognipath_private.ensure_profile(uuid, text, text) to cognipath_app;
grant usage on schema cognipath_private to supabase_auth_admin;
grant execute on function cognipath_private.protect_demo_user() to supabase_auth_admin;
