-- Fleet Books — core schema
-- Tables: vehicles, drivers, transactions, maintenance, loans, parts
-- All tables use uuid primary keys; human-readable codes (V001, D001, …) are
-- kept as unique `code` columns so the UI still shows familiar identifiers.

create extension if not exists "pgcrypto";

-- ========== ENUMS ==========
create type vehicle_type   as enum ('Car', 'Bike');
create type vehicle_status as enum ('Available', 'Assigned', 'Workshop', 'Retired');
create type driver_status  as enum ('Active', 'Pending', 'Suspended', 'Inactive');
create type driver_rating  as enum ('Good', 'Watch', 'High Risk');
create type tx_type        as enum ('Income', 'Expense');
create type payment_method as enum ('Cash', 'EFT', 'Card');
create type maint_type     as enum ('Service', 'Repair', 'Inspection');
create type maint_status   as enum ('Pending', 'In Progress', 'Completed', 'Cancelled');
create type loan_status    as enum ('Open', 'Closed', 'Written Off');

-- ========== TABLES ==========
create table public.drivers (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  full_name          text not null,
  phone              text,
  email              text,
  status             driver_status not null default 'Pending',
  deposit_balance    numeric(12,2) not null default 0,
  loan_balance       numeric(12,2) not null default 0,
  join_date          date not null default current_date,
  rating             driver_rating not null default 'Good',
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.vehicles (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  type               vehicle_type not null,
  make               text not null,
  model              text not null,
  registration       text unique not null,
  odometer_km        integer not null default 0 check (odometer_km >= 0),
  next_service_km    integer not null check (next_service_km >= 0),
  status             vehicle_status not null default 'Available',
  assigned_driver_id uuid references public.drivers(id) on delete set null,
  daily_target       numeric(12,2) not null default 0,
  insurance_due      date,
  license_due        date,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.transactions (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  tx_date            date not null,
  type               tx_type not null,
  category           text not null,
  amount             numeric(12,2) not null check (amount >= 0),
  method             payment_method not null default 'Cash',
  vehicle_id         uuid references public.vehicles(id) on delete set null,
  driver_id          uuid references public.drivers(id) on delete set null,
  note               text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.maintenance (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  vehicle_id         uuid not null references public.vehicles(id) on delete cascade,
  service_date       date not null,
  type               maint_type not null,
  cost               numeric(12,2) not null default 0,
  provider           text,
  odometer_km        integer not null check (odometer_km >= 0),
  next_service_km    integer not null check (next_service_km >= 0),
  status             maint_status not null default 'Pending',
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.loans (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  driver_id          uuid not null references public.drivers(id) on delete cascade,
  issue_date         date not null,
  amount             numeric(12,2) not null check (amount > 0),
  repaid             numeric(12,2) not null default 0 check (repaid >= 0),
  balance            numeric(12,2) generated always as (amount - repaid) stored,
  status             loan_status not null default 'Open',
  reason             text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.parts (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  purchase_date      date not null,
  vehicle_id         uuid references public.vehicles(id) on delete set null,
  maintenance_id     uuid references public.maintenance(id) on delete set null,
  part_name          text not null,
  supplier           text,
  qty                integer not null default 1 check (qty > 0),
  unit_cost          numeric(12,2) not null default 0 check (unit_cost >= 0),
  total_cost         numeric(12,2) generated always as (qty * unit_cost) stored,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ========== INDEXES ==========
create index idx_vehicles_driver        on public.vehicles(assigned_driver_id);
create index idx_vehicles_status        on public.vehicles(status);
create index idx_tx_date                on public.transactions(tx_date desc);
create index idx_tx_vehicle             on public.transactions(vehicle_id);
create index idx_tx_driver              on public.transactions(driver_id);
create index idx_tx_type_category       on public.transactions(type, category);
create index idx_maint_vehicle_date     on public.maintenance(vehicle_id, service_date desc);
create index idx_loans_driver           on public.loans(driver_id);
create index idx_loans_status           on public.loans(status);
create index idx_parts_vehicle_date     on public.parts(vehicle_id, purchase_date desc);

-- ========== updated_at TRIGGER ==========
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger trg_drivers_updated_at     before update on public.drivers     for each row execute function public.set_updated_at();
create trigger trg_vehicles_updated_at    before update on public.vehicles    for each row execute function public.set_updated_at();
create trigger trg_transactions_updated_at before update on public.transactions for each row execute function public.set_updated_at();
create trigger trg_maintenance_updated_at before update on public.maintenance for each row execute function public.set_updated_at();
create trigger trg_loans_updated_at       before update on public.loans       for each row execute function public.set_updated_at();
create trigger trg_parts_updated_at       before update on public.parts       for each row execute function public.set_updated_at();
