-- Historical snapshot of the driver that was assigned to the vehicle at the
-- moment an issue was logged. We dropped the original `reported_by_driver_id`
-- when issues became strictly per-vehicle; this re-introduces it purely as a
-- stable attribution so analytics like "problem drivers" stay honest after a
-- vehicle is reassigned.
--
-- Writes are owned by the app: AddIssueDialog captures the vehicle's current
-- `assigned_driver_id` at insert time. ON DELETE SET NULL keeps the issue row
-- alive when a driver is removed (the slot just becomes unattributed).
alter table public.vehicle_issues
  add column reported_by_driver_id uuid references public.drivers(id) on delete set null;

-- Backfill existing rows from the vehicle's current assignment so the view
-- is not empty the first time anyone opens Analytics after this migration.
update public.vehicle_issues i
set reported_by_driver_id = v.assigned_driver_id
from public.vehicles v
where v.id = i.vehicle_id
  and i.reported_by_driver_id is null
  and v.assigned_driver_id is not null;

create index if not exists idx_vehicle_issues_reported_driver
  on public.vehicle_issues(reported_by_driver_id);
