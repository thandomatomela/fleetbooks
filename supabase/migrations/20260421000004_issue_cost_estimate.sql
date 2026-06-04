-- Optional up-front cost estimate captured when an issue is logged. Distinct
-- from the "actual" cost we later derive from linked_maintenance / linked
-- transactions; this is a planning figure so you can size unresolved work.
alter table public.vehicle_issues
  add column cost_estimate numeric(12,2) check (cost_estimate is null or cost_estimate >= 0);
