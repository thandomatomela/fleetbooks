-- Dev-mode policies: allow the anon role (used by the unauthenticated web
-- client) full read/write. This exists so the prototype works before auth is
-- added; REMOVE OR TIGHTEN THIS BEFORE PRODUCTION.
--
-- To revert, drop the policies added here and rely on the authenticated-only
-- policies created in 20260419000003_rls_policies.sql.

do $$
declare
  t text;
begin
  foreach t in array array[
    'drivers','vehicles','transactions','maintenance','loans','parts'
  ]
  loop
    execute format($f$
      drop policy if exists "anon_read_%1$s"  on public.%1$I;
      drop policy if exists "anon_write_%1$s" on public.%1$I;
      create policy "anon_read_%1$s"  on public.%1$I
        for select to anon using (true);
      create policy "anon_write_%1$s" on public.%1$I
        for all    to anon using (true) with check (true);
    $f$, t);
  end loop;
end $$;
