-- User-authored categorization rules. When a statement row is imported and the
-- user picks a category that differs from the regex engine's suggestion, we
-- save the pattern->category mapping here so future imports auto-pick it.
--
-- `pattern` is a case-insensitive substring, not a regex; keeps the rules
-- human-authorable and safe to store. `tx_type` optionally scopes the rule to
-- Income or Expense only (null = applies to both).

create table public.categorization_rules (
  id           uuid primary key default gen_random_uuid(),
  pattern      text not null check (length(trim(pattern)) > 0),
  category     text not null,
  tx_type      text check (tx_type in ('Income', 'Expense')),
  match_count  integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (pattern, tx_type)
);

create trigger trg_categorization_rules_updated_at before update on public.categorization_rules
  for each row execute function public.set_updated_at();

create index idx_categorization_rules_pattern
  on public.categorization_rules (lower(pattern));

alter table public.categorization_rules enable row level security;

create policy "categorization_rules_select_authenticated"
  on public.categorization_rules for select to authenticated using (true);
create policy "categorization_rules_insert_authenticated"
  on public.categorization_rules for insert to authenticated with check (true);
create policy "categorization_rules_update_authenticated"
  on public.categorization_rules for update to authenticated using (true) with check (true);
create policy "categorization_rules_delete_authenticated"
  on public.categorization_rules for delete to authenticated using (true);

-- Dev: anon read/write so the prototype works without auth (matches migration 004).
create policy "anon_read_categorization_rules"  on public.categorization_rules
  for select to anon using (true);
create policy "anon_write_categorization_rules" on public.categorization_rules
  for all    to anon using (true) with check (true);
