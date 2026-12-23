-- Persistent, atomic, cross-instance quota enforcement for Google Maps computeRoutes.
-- Local migration prepared for review ONLY. Do NOT apply to production without approval.
-- Stores ONLY aggregate daily counts; no GPS coordinates, destination coordinates,
-- route history, or API keys are ever stored.

create table if not exists public.routing_quota_global (
  quota_date date primary key,
  used_count integer not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.routing_quota_user (
  quota_date date not null,
  user_id uuid not null,
  used_count integer not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (quota_date, user_id)
);

-- Enable RLS with NO client policies: only server-side service role / RPC may access.
alter table public.routing_quota_global enable row level security;
alter table public.routing_quota_user enable row level security;

revoke all on public.routing_quota_global from anon, authenticated;
revoke all on public.routing_quota_user from anon, authenticated;

-- Atomically reserve quota for `p_count` upstream Google route calls.
-- Fails safely by returning allowed = false if either global or per-user limit
-- would be exceeded.
create or replace function public.reserve_routing_quota(
  p_user_id uuid,
  p_count integer,
  p_global_limit integer default 50,
  p_user_limit integer default 20
)
returns table (
  allowed boolean,
  global_remaining integer,
  user_remaining integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_global_used integer;
  v_user_used integer;
begin
  if p_user_id is null or p_count is null or p_count <= 0 or p_count > 5 then
    return query select false, 0, 0;
    return;
  end if;

  -- Ensure rows exist for today (UTC aligns with Google API daily reset window).
  insert into public.routing_quota_global (quota_date, used_count)
  values (v_today, 0)
  on conflict (quota_date) do nothing;

  insert into public.routing_quota_user (quota_date, user_id, used_count)
  values (v_today, p_user_id, 0)
  on conflict (quota_date, user_id) do nothing;

  -- Lock global row first in consistent order to prevent deadlocks under concurrency.
  select used_count into v_global_used
  from public.routing_quota_global
  where quota_date = v_today
  for update;

  select used_count into v_user_used
  from public.routing_quota_user
  where quota_date = v_today and user_id = p_user_id
  for update;

  if v_global_used + p_count > p_global_limit or v_user_used + p_count > p_user_limit then
    return query select
      false,
      greatest(0, p_global_limit - v_global_used),
      greatest(0, p_user_limit - v_user_used);
    return;
  end if;

  update public.routing_quota_global
  set used_count = v_global_used + p_count,
      updated_at = now()
  where quota_date = v_today;

  update public.routing_quota_user
  set used_count = v_user_used + p_count,
      updated_at = now()
  where quota_date = v_today and user_id = p_user_id;

  return query select
    true,
    greatest(0, p_global_limit - (v_global_used + p_count)),
    greatest(0, p_user_limit - (v_user_used + p_count));
end;
$$;

revoke all on function public.reserve_routing_quota(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_routing_quota(uuid, integer, integer, integer) to service_role;
