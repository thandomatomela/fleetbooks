-- Reconciliation log: snapshots of (actual vs expected) balance on a given
-- date per account. If the delta is non-zero the user can ask the app to
-- post an adjustment transaction (Income or Expense, category = Reconciliation)
-- to close the gap; that transaction's id is stored on the record so we
-- can trace which drift each capture absorbed.

create table public.reconciliations (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.accounts(id) on delete cascade,
  statement_date    date not null,
  actual_balance    numeric(14,2) not null,
  expected_balance  numeric(14,2) not null,
  delta             numeric(14,2) generated always as (actual_balance - expected_balance) stored,
  adjustment_tx_id  uuid references public.transactions(id) on delete set null,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger trg_reconciliations_updated_at before update on public.reconciliations
  for each row execute function public.set_updated_at();

create index idx_reconciliations_account_date
  on public.reconciliations(account_id, statement_date desc);

alter table public.reconciliations enable row level security;

create policy "reconciliations_select_authenticated"
  on public.reconciliations for select to authenticated using (true);
create policy "reconciliations_insert_authenticated"
  on public.reconciliations for insert to authenticated with check (true);
create policy "reconciliations_update_authenticated"
  on public.reconciliations for update to authenticated using (true) with check (true);
create policy "reconciliations_delete_authenticated"
  on public.reconciliations for delete to authenticated using (true);

-- Dev: anon read/write so the prototype works without auth (matches migration 004).
create policy "anon_read_reconciliations"  on public.reconciliations
  for select to anon using (true);
create policy "anon_write_reconciliations" on public.reconciliations
  for all    to anon using (true) with check (true);
