-- Backfill any auth.users rows that don't yet have a profiles row, and expose
-- an idempotent self-service RPC the client can call when it lands on the
-- "Account not set up" screen. Both run as SECURITY DEFINER so they bypass
-- the profiles RLS (which has no INSERT policy by design — rows are created
-- by triggers / RPCs only).
--
-- Why this is needed: users created before `on_auth_user_created` existed, or
-- created while the trigger errored (e.g. duplicate email collisions during
-- early dev), have no profile row. RLS then silently filters them out and the
-- app shows "Account not set up". This RPC lets them self-heal without an
-- Admin having to intervene.

-- 1. One-shot backfill for any existing auth.users without a profile.
insert into public.profiles (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)) as full_name,
  case
    when not exists (select 1 from public.profiles where role = 'Admin')
      then 'Admin'::app_role
    else 'Worker'::app_role
  end as role
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
  and u.email is not null;

-- 2. RPC: provision the caller's profile if it doesn't already exist. Returns
--    the resulting profile row. Safe to call repeatedly.
create or replace function public.provision_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  u_email text;
  u_name text;
  is_first boolean;
  result public.profiles;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- Fast path: row already exists.
  select * into result from public.profiles where id = uid;
  if found then
    return result;
  end if;

  -- Pull identity from auth.users (bypasses RLS via SECURITY DEFINER).
  select email, coalesce(raw_user_meta_data->>'full_name', split_part(email, '@', 1))
    into u_email, u_name
  from auth.users
  where id = uid;

  if u_email is null then
    raise exception 'auth user not found for %', uid using errcode = 'P0002';
  end if;

  select not exists (select 1 from public.profiles where role = 'Admin') into is_first;

  insert into public.profiles (id, email, full_name, role)
  values (uid, u_email, u_name, case when is_first then 'Admin'::app_role else 'Worker'::app_role end)
  returning * into result;

  return result;
end;
$$;

grant execute on function public.provision_my_profile() to authenticated;
