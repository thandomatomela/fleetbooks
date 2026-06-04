-- Vehicle issues: a manual issue-tracker for things drivers / operators spot
-- that need follow-up (brake squeal, license disc expiring, insurance lapse,
-- paperwork to collect). Separate from `maintenance` because not every issue
-- becomes a workshop job; some are admin / compliance.
--
-- Companion tables:
--   issue_comments     — chronological notes thread on an issue.
--   issue_attachments  — Supabase Storage file refs (photos of the fault,
--                         scanned license disc, etc).

create table public.vehicle_issues (
  id                     uuid primary key default gen_random_uuid(),
  code                   text not null unique,
  vehicle_id             uuid references public.vehicles(id) on delete set null,
  reported_by_driver_id  uuid references public.drivers(id)  on delete set null,
  assigned_driver_id     uuid references public.drivers(id)  on delete set null,
  title                  text not null check (length(trim(title)) > 0),
  description            text,
  category               text not null check (category in (
    'Mechanical', 'Compliance', 'Safety', 'Admin', 'Other'
  )),
  priority               text not null check (priority in (
    'Low', 'Medium', 'High', 'Critical'
  )),
  status                 text not null check (status in (
    'Open', 'In Progress', 'Resolved', 'Cancelled'
  )),
  reported_date          date not null default (current_date),
  due_date               date,
  resolved_date          date,
  resolution_note        text,
  linked_maintenance_id  uuid references public.maintenance(id)  on delete set null,
  linked_transaction_id  uuid references public.transactions(id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create trigger trg_vehicle_issues_updated_at before update on public.vehicle_issues
  for each row execute function public.set_updated_at();

create index idx_vehicle_issues_vehicle  on public.vehicle_issues (vehicle_id);
create index idx_vehicle_issues_status   on public.vehicle_issues (status);
create index idx_vehicle_issues_due      on public.vehicle_issues (due_date) where status in ('Open','In Progress');

alter table public.vehicle_issues enable row level security;

create policy "vehicle_issues_select_authenticated"
  on public.vehicle_issues for select to authenticated using (true);
create policy "vehicle_issues_insert_authenticated"
  on public.vehicle_issues for insert to authenticated with check (true);
create policy "vehicle_issues_update_authenticated"
  on public.vehicle_issues for update to authenticated using (true) with check (true);
create policy "vehicle_issues_delete_authenticated"
  on public.vehicle_issues for delete to authenticated using (true);

create policy "anon_read_vehicle_issues"  on public.vehicle_issues
  for select to anon using (true);
create policy "anon_write_vehicle_issues" on public.vehicle_issues
  for all    to anon using (true) with check (true);

-- --- comments thread ------------------------------------------------------

create table public.issue_comments (
  id          uuid primary key default gen_random_uuid(),
  issue_id    uuid not null references public.vehicle_issues(id) on delete cascade,
  body        text not null check (length(trim(body)) > 0),
  author      text,
  created_at  timestamptz not null default now()
);

create index idx_issue_comments_issue on public.issue_comments (issue_id, created_at);

alter table public.issue_comments enable row level security;

create policy "issue_comments_select_authenticated"
  on public.issue_comments for select to authenticated using (true);
create policy "issue_comments_insert_authenticated"
  on public.issue_comments for insert to authenticated with check (true);
create policy "issue_comments_delete_authenticated"
  on public.issue_comments for delete to authenticated using (true);

create policy "anon_read_issue_comments"  on public.issue_comments
  for select to anon using (true);
create policy "anon_write_issue_comments" on public.issue_comments
  for all    to anon using (true) with check (true);

-- --- attachments ----------------------------------------------------------

create table public.issue_attachments (
  id          uuid primary key default gen_random_uuid(),
  issue_id    uuid not null references public.vehicle_issues(id) on delete cascade,
  storage_path text not null,
  file_name   text not null,
  content_type text,
  size_bytes  integer,
  created_at  timestamptz not null default now()
);

create index idx_issue_attachments_issue on public.issue_attachments (issue_id, created_at);

alter table public.issue_attachments enable row level security;

create policy "issue_attachments_select_authenticated"
  on public.issue_attachments for select to authenticated using (true);
create policy "issue_attachments_insert_authenticated"
  on public.issue_attachments for insert to authenticated with check (true);
create policy "issue_attachments_delete_authenticated"
  on public.issue_attachments for delete to authenticated using (true);

create policy "anon_read_issue_attachments"  on public.issue_attachments
  for select to anon using (true);
create policy "anon_write_issue_attachments" on public.issue_attachments
  for all    to anon using (true) with check (true);
