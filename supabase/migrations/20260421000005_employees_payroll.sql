-- Employees, payslips, and vehicle/driver type tagging.
--
-- Background: `drivers` historically meant "someone who pays the company to
-- rent a vehicle". The business now also runs courier vehicles driven by
-- salaried staff, and employs office workers (accountant, receptionist). This
-- migration introduces:
--
--   1. `employees`      — everyone on the company payroll (salaried drivers,
--                         owner, office staff). Separate from `drivers` so HR
--                         concerns don't bleed into the rental-customer table.
--   2. `drivers.type`   — 'Rental' (pays us) or 'Salaried' (we pay them). A
--                         salaried driver is also an employee, linked via
--                         `drivers.employee_id`.
--   3. `vehicles.use_type` — 'Rental' (rented out) or 'Pool' (company-operated
--                         courier cars). Maintenance/issues behave the same;
--                         comparative analytics split by use_type so pool and
--                         rental cars aren't ranked against each other.
--   4. `payslips`       — variable monthly/fortnightly/weekly pay runs with
--                         optional SA PAYE/UIF toggles. Earnings and deductions
--                         are jsonb arrays of {label, amount} lines; the totals
--                         (gross/net) are stored alongside for fast reads.
--   5. Compatibility rule: a Rental vehicle may only be assigned a Rental
--                         driver; a Pool vehicle may only be assigned a
--                         Salaried driver. Enforced by trigger (cross-table).
--
-- The `"Salary"` expense category isn't defined in SQL anywhere (categories
-- live in app code), so no schema change is needed there — that constant is
-- added in src/features/transactions/categories.ts.

-- ========== ENUMS ==========
create type driver_type       as enum ('Rental', 'Salaried');
create type vehicle_use_type  as enum ('Rental', 'Pool');
create type employee_role     as enum ('Owner', 'Driver', 'Receptionist', 'Accountant', 'Manager', 'Admin', 'Other');
create type pay_frequency     as enum ('Monthly', 'Fortnightly', 'Weekly');
create type employment_status as enum ('Active', 'On Leave', 'Terminated');
create type payslip_status    as enum ('Draft', 'Issued', 'Paid');

-- ========== employees ==========
create table public.employees (
  id                      uuid primary key default gen_random_uuid(),
  code                    text unique not null,
  full_name               text not null,
  phone                   text,
  email                   text,
  id_number               text,
  role                    employee_role not null default 'Other',
  pay_frequency           pay_frequency not null default 'Monthly',
  pay_day                 integer check (pay_day is null or (pay_day between 1 and 31)),
  bank_name               text,
  bank_account_number     text,
  bank_branch_code        text,
  employment_start_date   date not null default current_date,
  status                  employment_status not null default 'Active',
  notes                   text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index idx_employees_status on public.employees (status);
create index idx_employees_role   on public.employees (role);

create trigger trg_employees_updated_at before update on public.employees
  for each row execute function public.set_updated_at();

-- ========== drivers.type + drivers.employee_id ==========
alter table public.drivers
  add column type         driver_type not null default 'Rental',
  add column employee_id  uuid references public.employees(id) on delete set null;

-- Rental drivers never have an employee link; salaried drivers always do.
alter table public.drivers
  add constraint drivers_type_employee_link check (
    (type = 'Rental'   and employee_id is null) or
    (type = 'Salaried' and employee_id is not null)
  );

create index idx_drivers_type         on public.drivers (type);
create index idx_drivers_employee_id  on public.drivers (employee_id);

-- ========== vehicles.use_type ==========
alter table public.vehicles
  add column use_type vehicle_use_type not null default 'Rental';

create index idx_vehicles_use_type on public.vehicles (use_type);

-- ========== cross-table compatibility rule ==========
-- A Rental vehicle only accepts a Rental driver; a Pool vehicle only accepts a
-- Salaried driver. Enforced on both sides: vehicle assignment changes and
-- driver type changes. A null `assigned_driver_id` is always fine.
create or replace function public.check_vehicle_driver_type_match()
returns trigger language plpgsql as $$
declare
  d_type driver_type;
begin
  if tg_table_name = 'vehicles' then
    if new.assigned_driver_id is null then
      return new;
    end if;
    select type into d_type from public.drivers where id = new.assigned_driver_id;
    if d_type is null then
      return new;
    end if;
    if new.use_type = 'Rental' and d_type <> 'Rental' then
      raise exception 'Rental vehicles can only be assigned to Rental drivers';
    end if;
    if new.use_type = 'Pool' and d_type <> 'Salaried' then
      raise exception 'Pool vehicles can only be assigned to Salaried drivers';
    end if;
    return new;
  end if;

  if tg_table_name = 'drivers' then
    -- Block switching a driver's type while they're assigned to an
    -- incompatible vehicle. UI should unassign first.
    if new.type = old.type then
      return new;
    end if;
    if exists (
      select 1 from public.vehicles v
      where v.assigned_driver_id = new.id
        and ((v.use_type = 'Rental' and new.type <> 'Rental')
          or (v.use_type = 'Pool'   and new.type <> 'Salaried'))
    ) then
      raise exception 'Cannot change driver type while assigned to an incompatible vehicle';
    end if;
    return new;
  end if;

  return new;
end $$;

create trigger trg_vehicles_driver_type_match
  before insert or update of assigned_driver_id, use_type on public.vehicles
  for each row execute function public.check_vehicle_driver_type_match();

create trigger trg_drivers_type_change
  before update of type on public.drivers
  for each row execute function public.check_vehicle_driver_type_match();

-- ========== payslips ==========
create table public.payslips (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  employee_id        uuid not null references public.employees(id) on delete cascade,
  period_start       date not null,
  period_end         date not null,
  pay_date           date not null,
  earnings           jsonb not null default '[]'::jsonb,
  deductions         jsonb not null default '[]'::jsonb,
  gross              numeric(12,2) not null default 0 check (gross >= 0),
  total_deductions   numeric(12,2) not null default 0 check (total_deductions >= 0),
  net                numeric(12,2) not null default 0,
  apply_paye         boolean not null default false,
  apply_uif          boolean not null default false,
  status             payslip_status not null default 'Draft',
  account_id         uuid references public.accounts(id)     on delete set null,
  transaction_id     uuid references public.transactions(id) on delete set null,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (period_end >= period_start)
);

create index idx_payslips_employee on public.payslips (employee_id, period_end desc);
create index idx_payslips_status   on public.payslips (status);
create index idx_payslips_pay_date on public.payslips (pay_date desc);

create trigger trg_payslips_updated_at before update on public.payslips
  for each row execute function public.set_updated_at();

-- ========== RLS ==========
alter table public.employees enable row level security;
alter table public.payslips  enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['employees', 'payslips']
  loop
    execute format($f$
      create policy "authenticated_read_%1$s"  on public.%1$I
        for select to authenticated using (true);
      create policy "authenticated_write_%1$s" on public.%1$I
        for all    to authenticated using (true) with check (true);
      create policy "anon_read_%1$s"  on public.%1$I
        for select to anon using (true);
      create policy "anon_write_%1$s" on public.%1$I
        for all    to anon using (true) with check (true);
    $f$, t);
  end loop;
end $$;
