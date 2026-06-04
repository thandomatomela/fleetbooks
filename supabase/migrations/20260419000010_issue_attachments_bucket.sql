-- Storage bucket for issue attachments (photos of faults, scanned licenses,
-- receipts). Public bucket so anon reads work without signed URLs in dev;
-- restrict in production by flipping `public` to false and issuing signed URLs.

insert into storage.buckets (id, name, public)
values ('issue-attachments', 'issue-attachments', true)
on conflict (id) do nothing;

-- Let authenticated + anon users read / write objects in this bucket. Mirrors
-- the dev-friendly posture of the rest of the schema; tighten for prod.
create policy "issue_attachments_read"
  on storage.objects for select
  using (bucket_id = 'issue-attachments');

create policy "issue_attachments_write"
  on storage.objects for insert
  with check (bucket_id = 'issue-attachments');

create policy "issue_attachments_update"
  on storage.objects for update
  using (bucket_id = 'issue-attachments');

create policy "issue_attachments_delete"
  on storage.objects for delete
  using (bucket_id = 'issue-attachments');
