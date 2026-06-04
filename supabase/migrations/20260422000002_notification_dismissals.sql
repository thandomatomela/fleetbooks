-- Persistent dismissals for computed notifications.
-- The notifications themselves are derived from vehicles/issues/drivers rows,
-- so "deleting" a notification really means "remember not to show this exact
-- instance". The `notification_key` embeds both the alert id and the
-- underlying trigger timestamp, so when the underlying data changes
-- (e.g. a new license_due is set) the key also changes and the alert
-- resurfaces on its own.

create table public.notification_dismissals (
  id               uuid primary key default gen_random_uuid(),
  notification_key text unique not null,
  dismissed_at     timestamptz not null default now()
);

create index idx_notification_dismissals_dismissed_at
  on public.notification_dismissals (dismissed_at desc);

-- ========== RLS ==========
alter table public.notification_dismissals enable row level security;

do $$
begin
  execute $pol$
    create policy "authenticated_read_notification_dismissals"
      on public.notification_dismissals for select to authenticated using (true);
    create policy "authenticated_write_notification_dismissals"
      on public.notification_dismissals for all to authenticated using (true) with check (true);
    create policy "anon_read_notification_dismissals"
      on public.notification_dismissals for select to anon using (true);
    create policy "anon_write_notification_dismissals"
      on public.notification_dismissals for all to anon using (true) with check (true);
  $pol$;
end $$;
