-- Role-based access control. Adds:
--   * app_role enum             — Admin / Accountant / Worker / Driver
--   * public.profiles table     — one row per auth.users row, holds the role
--                                 and (optionally) links a Driver-role user
--                                 to the drivers row that represents them
--   * handle_new_user trigger   — auto-creates a profile when a new auth.users
--                                 row appears. The very first user to sign up
--                                 is promoted to Admin so the system can
--                                 bootstrap; everyone after defaults to Worker
--                                 and an Admin promotes them.
--   * current_user_role()       — SECURITY DEFINER helper used by RLS / app
--   * profiles RLS              — users can read their own row; Admin can
--                                 read & update everyone.
--
-- NOTE: This migration deliberately leaves the existing permissive policies
-- on the operational tables (drivers, vehicles, transactions, ...) alone —
-- they're still enforced at the UI layer. A follow-up migration will
-- tighten DB-level RLS once the UI gates have settled.

create type app_role as enum ('Admin', 'Accountant', 'Worker', 'Driver');

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  role        app_role not null default 'Worker',
  driver_id   uuid references public.drivers(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index profiles_role_idx on public.profiles(role);

-- Touch updated_at on every UPDATE.
create or replace function public.touch_profiles_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_profiles_touch
  before update on public.profiles
  for each row execute function public.touch_profiles_updated_at();

-- Auto-create a profile when an auth user appears.
-- First user becomes Admin (bootstrap); everyone else defaults to Worker.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_first boolean;
  resolved_name text;
begin
  select not exists (select 1 from public.profiles where role = 'Admin') into is_first;
  resolved_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    split_part(new.email, '@', 1)
  );
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    resolved_name,
    case when is_first then 'Admin'::app_role else 'Worker'::app_role end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Stable helper for RLS / RPC — returns the current user's role, or null
-- if the request isn't authenticated.
create or replace function public.current_user_role()
returns app_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Profiles RLS.
alter table public.profiles enable row level security;

-- Authenticated users can read their own profile.
create policy "profiles_self_read"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

-- Admin can read every profile.
create policy "profiles_admin_read"
  on public.profiles for select
  to authenticated
  using (public.current_user_role() = 'Admin');

-- Admin can update any profile (role assignment, driver linkage, name).
create policy "profiles_admin_update"
  on public.profiles for update
  to authenticated
  using (public.current_user_role() = 'Admin')
  with check (public.current_user_role() = 'Admin');

-- Admin can delete a profile (cascades from auth.users normally).
create policy "profiles_admin_delete"
  on public.profiles for delete
  to authenticated
  using (public.current_user_role() = 'Admin');

-- No INSERT policy: rows are created exclusively by the on_auth_user_created
-- trigger, which runs as SECURITY DEFINER and bypasses RLS.
