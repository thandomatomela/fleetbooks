-- Component / sub-category on an issue (e.g. Engine, Suspension, License).
-- Free text so new categories don't need a migration; the UI offers a
-- suggested list per top-level category but still accepts typed entries.
alter table public.vehicle_issues
  add column subcategory text;
