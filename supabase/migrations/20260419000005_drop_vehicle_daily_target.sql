-- Remove the `daily_target` column from vehicles. The concept is no longer
-- tracked at the vehicle level.

alter table public.vehicles
  drop column if exists daily_target;
