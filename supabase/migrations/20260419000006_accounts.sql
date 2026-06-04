-- Introduce the accounts concept so transactions reference a pot of money
-- (bank, cash, card) instead of just a loose `method` label. Opening balance
-- + opening date let us compute an expected balance at any point in time.
--
-- Two accounts are seeded from the existing `method` values so the backfill
-- can assign an account_id to every transaction without nulls.

create type account_kind as enum ('Bank', 'Cash', 'Card');

create table public.accounts (
  id              uuid primary key default gen_random_uuid(),
  code            text unique not null,
  name            text not null,
  kind            account_kind not null,
  opening_balance numeric(14,2) not null default 0,
  opening_date    date not null default current_date,
  currency        text not null default 'ZAR',
  is_active       boolean not null default true,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger trg_accounts_updated_at before update on public.accounts
  for each row execute function public.set_updated_at();

create index idx_accounts_kind on public.accounts(kind) where is_active;

-- Seed the two defaults so existing transactions have somewhere to land.
insert into public.accounts (code, name, kind)
values
  ('A001', 'Standard Bank', 'Bank'),
  ('A002', 'Cash',          'Cash');

-- Add nullable reference, backfill from method, then enforce NOT NULL.
alter table public.transactions
  add column account_id uuid references public.accounts(id) on delete restrict;

update public.transactions t
set account_id = case
  when t.method = 'Cash' then (select id from public.accounts where code = 'A002')
  else                        (select id from public.accounts where code = 'A001')
end;

alter table public.transactions alter column account_id set not null;

create index idx_tx_account on public.transactions(account_id);

-- Remove the old method column + enum now that data has been migrated.
alter table public.transactions drop column method;
drop type payment_method;

-- RLS: match the authenticated-only pattern from migration 003.
alter table public.accounts enable row level security;

create policy "accounts_select_authenticated"
  on public.accounts for select to authenticated using (true);
create policy "accounts_insert_authenticated"
  on public.accounts for insert to authenticated with check (true);
create policy "accounts_update_authenticated"
  on public.accounts for update to authenticated using (true) with check (true);
create policy "accounts_delete_authenticated"
  on public.accounts for delete to authenticated using (true);

-- Anon dev policies (mirror migration 004 so dogfooding works without auth).
create policy "anon_read_accounts"  on public.accounts
  for select to anon using (true);
create policy "anon_write_accounts" on public.accounts
  for all    to anon using (true) with check (true);
