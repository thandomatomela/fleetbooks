-- Tighten vehicle_issues: every issue is about a specific vehicle.
-- The driver is derived at read-time from vehicles.assigned_driver_id
-- (same pegging model used by transactions / maintenance), so the two
-- driver columns on the issue row are redundant.

-- Drop any existing rows without a vehicle_id so the NOT NULL constraint
-- can be applied. In practice this table is still fresh.
delete from public.vehicle_issues where vehicle_id is null;

-- Swap ON DELETE SET NULL for ON DELETE CASCADE and make the column required.
alter table public.vehicle_issues
  drop constraint if exists vehicle_issues_vehicle_id_fkey;

alter table public.vehicle_issues
  add constraint vehicle_issues_vehicle_id_fkey
  foreign key (vehicle_id) references public.vehicles(id) on delete cascade;

alter table public.vehicle_issues
  alter column vehicle_id set not null;

-- Remove the driver columns — derived from vehicles.assigned_driver_id now.
alter table public.vehicle_issues
  drop column if exists reported_by_driver_id,
  drop column if exists assigned_driver_id;
