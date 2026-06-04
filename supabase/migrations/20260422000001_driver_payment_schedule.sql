-- Driver identification + rental payment schedule + WhatsApp reminder queue.
-- Enables:
--   * storing SA ID numbers directly on drivers (rental drivers have no
--     employee record to mirror from)
--   * detecting rental drivers who are late on their rent by computing a
--     next-due date from (last_rental_payment, payment_frequency, payment_day)
--   * scheduling outbound reminders via a pluggable provider (Meta Cloud API,
--     Twilio WhatsApp, 360dialog). The Edge Function is added separately.

-- ========== drivers: identity + payment schedule ==========
alter table public.drivers
  add column id_number          text,
  add column payment_frequency  pay_frequency,  -- nullable; rental drivers only
  add column payment_day        integer,        -- Weekly/Fortnightly: 1-7 (Mon=1). Monthly: 1-31.
  add column payment_amount     numeric(12,2),  -- optional expected rent
  add column grace_hours        integer not null default 12;

-- `payment_day` range depends on `payment_frequency`.
alter table public.drivers
  add constraint drivers_payment_day_range check (
    payment_day is null
    or (payment_frequency in ('Weekly', 'Fortnightly') and payment_day between 1 and 7)
    or (payment_frequency = 'Monthly' and payment_day between 1 and 31)
  );

alter table public.drivers
  add constraint drivers_payment_amount_positive check (
    payment_amount is null or payment_amount > 0
  );

alter table public.drivers
  add constraint drivers_grace_hours_range check (grace_hours between 0 and 168);

create index idx_drivers_payment_schedule
  on public.drivers (payment_frequency, payment_day)
  where payment_frequency is not null;

-- ========== driver_reminder_queue ==========
-- One row per outbound reminder attempt. The Edge Function reads `queued`
-- rows, calls the WhatsApp provider, and flips status to `sent` or `failed`.
-- `kind` is free text for now; seed values we use internally:
--   'rental_payment_overdue'   · the rent is late
--   'license_expiring'         · license disc expiring soon on a vehicle
--                                 assigned to this driver
--   'manual'                   · ad-hoc from the UI

create type reminder_status as enum ('queued', 'sent', 'failed', 'cancelled');

create table public.driver_reminder_queue (
  id                uuid primary key default gen_random_uuid(),
  driver_id         uuid not null references public.drivers(id) on delete cascade,
  kind              text not null,
  due_at            timestamptz not null default now(),
  status            reminder_status not null default 'queued',
  phone             text,              -- snapshot at enqueue-time (drivers.phone may change)
  template_name     text,              -- WhatsApp template if applicable
  payload           jsonb not null default '{}'::jsonb,  -- template variables / body
  provider          text,              -- 'meta' | 'twilio' | '360dialog' | null
  provider_msg_id   text,
  sent_at           timestamptz,
  error             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index idx_reminder_queue_status on public.driver_reminder_queue (status, due_at);
create index idx_reminder_queue_driver on public.driver_reminder_queue (driver_id, created_at desc);

create trigger trg_reminder_queue_updated_at before update on public.driver_reminder_queue
  for each row execute function public.set_updated_at();

-- ========== RLS ==========
alter table public.driver_reminder_queue enable row level security;

do $$
begin
  execute $pol$
    create policy "authenticated_read_driver_reminder_queue"
      on public.driver_reminder_queue for select to authenticated using (true);
    create policy "authenticated_write_driver_reminder_queue"
      on public.driver_reminder_queue for all to authenticated using (true) with check (true);
    create policy "anon_read_driver_reminder_queue"
      on public.driver_reminder_queue for select to anon using (true);
    create policy "anon_write_driver_reminder_queue"
      on public.driver_reminder_queue for all to anon using (true) with check (true);
  $pol$;
end $$;
