-- Org-wide application settings. Single-row table (singleton enforced via
-- the `id boolean primary key check (id = true)` trick) holding values that
-- an Admin can edit live in the UI:
--   * Company branding (overrides the hardcoded defaults in src/lib/branding.ts
--     for the in-app display; PDFs continue to use the hardcoded values until
--     a follow-up change wires them through too).
--   * Custom transaction categories that extend the built-in income / expense
--     lists.
--
-- All authenticated users can read settings (the company name is rendered in
-- the header for everyone). Only Admins can update.

create table public.app_settings (
  id boolean primary key default true check (id = true),
  company_name        text,
  company_tagline     text,
  company_address     text[] default '{}'::text[],
  company_phone       text,
  company_email       text,
  company_website     text,
  custom_income_categories  text[] not null default '{}'::text[],
  custom_expense_categories text[] not null default '{}'::text[],
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id) on delete set null
);

-- Seed the singleton row.
insert into public.app_settings (id) values (true) on conflict do nothing;

create or replace function public.touch_app_settings_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_app_settings_updated_at();

alter table public.app_settings enable row level security;

create policy "app_settings_read"
  on public.app_settings for select
  to authenticated
  using (true);

create policy "app_settings_admin_update"
  on public.app_settings for update
  to authenticated
  using (public.current_user_role() = 'Admin')
  with check (public.current_user_role() = 'Admin');

-- No INSERT/DELETE policies — the singleton is created here and never removed.
