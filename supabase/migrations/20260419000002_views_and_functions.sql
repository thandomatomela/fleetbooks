-- Analytics views and helper functions.
-- Keeps computation in the database so the frontend can simply SELECT.

-- Per-vehicle profitability: income, expenses, net.
create or replace view public.vehicle_profitability as
select
  v.id                          as vehicle_id,
  v.code                        as vehicle_code,
  v.make || ' ' || v.model      as vehicle_name,
  coalesce(sum(t.amount) filter (where t.type = 'Income'),  0) as income,
  coalesce(sum(t.amount) filter (where t.type = 'Expense'), 0) as expenses,
  coalesce(sum(t.amount) filter (where t.type = 'Income'),  0)
  - coalesce(sum(t.amount) filter (where t.type = 'Expense'), 0) as net
from public.vehicles v
left join public.transactions t on t.vehicle_id = v.id
group by v.id, v.code, v.make, v.model;

-- Cashflow by category: positive for income, negative for expense (signed).
create or replace view public.cashflow_by_category as
select
  category,
  sum(case when type = 'Income' then amount else -amount end) as value
from public.transactions
group by category
order by category;

-- Pure expense breakdown (unsigned).
create or replace view public.expense_breakdown as
select category, sum(amount) as value
from public.transactions
where type = 'Expense'
group by category
order by value desc;

-- Monthly cashflow trend for the last 12 months.
create or replace view public.cashflow_monthly as
select
  date_trunc('month', tx_date)::date as month,
  sum(amount) filter (where type = 'Income')                       as income,
  sum(amount) filter (where type = 'Expense')                      as expenses,
  sum(case when type = 'Income' then amount else -amount end)      as net
from public.transactions
where tx_date >= (current_date - interval '12 months')
group by 1
order by 1;

-- Service-due alerts: vehicles within `threshold_km` of next service.
create or replace function public.vehicles_due_for_service(threshold_km int default 3000)
returns table (
  vehicle_id       uuid,
  code             text,
  make             text,
  model            text,
  registration     text,
  odometer_km      int,
  next_service_km  int,
  remaining_km     int
) language sql stable as $$
  select
    id, code, make, model, registration,
    odometer_km, next_service_km,
    (next_service_km - odometer_km) as remaining_km
  from public.vehicles
  where (next_service_km - odometer_km) <= threshold_km
  order by remaining_km asc
$$;

-- Combined alert feed: service, insurance, license.
create or replace view public.vehicle_alerts as
select
  v.id        as vehicle_id,
  v.code,
  v.make || ' ' || v.model as vehicle_name,
  v.registration,
  'service'   as alert_type,
  'Service due in ' || (v.next_service_km - v.odometer_km) || ' km' as message,
  (v.next_service_km - v.odometer_km)::text as severity_key
from public.vehicles v
where (v.next_service_km - v.odometer_km) <= 3000

union all

select
  v.id, v.code, v.make || ' ' || v.model, v.registration,
  'insurance',
  'Insurance renewal on ' || to_char(v.insurance_due, 'YYYY-MM-DD'),
  (v.insurance_due - current_date)::text
from public.vehicles v
where v.insurance_due is not null
  and v.insurance_due <= current_date + interval '30 days'

union all

select
  v.id, v.code, v.make || ' ' || v.model, v.registration,
  'license',
  'License renewal on ' || to_char(v.license_due, 'YYYY-MM-DD'),
  (v.license_due - current_date)::text
from public.vehicles v
where v.license_due is not null
  and v.license_due <= current_date + interval '30 days';

-- Keep a loan's balance consistent when repayments are tracked separately.
-- (Currently `balance` is a generated column, so no trigger is needed; this
--  placeholder exists for future logic such as cascading repayments into
--  driver.loan_balance.)
create or replace function public.sync_driver_loan_balance()
returns trigger language plpgsql as $$
begin
  update public.drivers d
     set loan_balance = coalesce((
       select sum(balance) from public.loans l
        where l.driver_id = d.id and l.status = 'Open'
     ), 0)
   where d.id = coalesce(new.driver_id, old.driver_id);
  return coalesce(new, old);
end $$;

create trigger trg_loans_sync_driver
after insert or update or delete on public.loans
for each row execute function public.sync_driver_loan_balance();
