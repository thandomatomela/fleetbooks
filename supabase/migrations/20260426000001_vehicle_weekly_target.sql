-- Per-vehicle weekly revenue target + workshop downtime tracking.
--
-- weekly_target  : how much we expect this vehicle to bring in per 7-day week.
--                  Used to compute "money lost" while the vehicle is sitting
--                  in workshop instead of earning. 0 disables the metric.
-- workshop_since : timestamp of the most recent transition into 'Workshop'.
--                  Cleared automatically when status moves out of Workshop.
--                  Maintained by the trigger below so the application layer
--                  never needs to remember to set it.

alter table public.vehicles
  add column if not exists weekly_target  numeric(12,2) not null default 0,
  add column if not exists workshop_since timestamptz;

create or replace function public.set_workshop_since()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'Workshop'
     and (tg_op = 'INSERT' or old.status is distinct from 'Workshop') then
    new.workshop_since := now();
  elsif new.status <> 'Workshop' then
    new.workshop_since := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_vehicle_workshop_since on public.vehicles;
create trigger trg_vehicle_workshop_since
  before insert or update of status on public.vehicles
  for each row execute function public.set_workshop_since();

-- Backfill: any vehicle currently in Workshop with no timestamp gets one
-- anchored to its updated_at, so the loss meter has somewhere to start.
update public.vehicles
   set workshop_since = updated_at
 where status = 'Workshop'
   and workshop_since is null;
