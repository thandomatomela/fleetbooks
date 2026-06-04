-- Row-Level Security.
-- Starter policy: any authenticated user has full access. Tighten later when
-- multi-tenant ownership or roles (admin/manager/clerk) are introduced.

alter table public.drivers      enable row level security;
alter table public.vehicles     enable row level security;
alter table public.transactions enable row level security;
alter table public.maintenance  enable row level security;
alter table public.loans        enable row level security;
alter table public.parts        enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'drivers','vehicles','transactions','maintenance','loans','parts'
  ]
  loop
    execute format($f$
      create policy "authenticated_read_%1$s"  on public.%1$I
        for select to authenticated using (true);
      create policy "authenticated_write_%1$s" on public.%1$I
        for all    to authenticated using (true) with check (true);
    $f$, t);
  end loop;
end $$;
