-- Remove anonymous access to existing business tables and views.
REVOKE ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
FROM anon;
-- Remove policies allowing anonymous access.
DO $$
DECLARE
    p RECORD;
BEGIN
    FOR p IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND roles = ARRAY['anon']::name[]
    LOOP
        EXECUTE format(
            'DROP POLICY IF EXISTS %I ON %I.%I',
            p.policyname,
            p.schemaname,
            p.tablename
        );
    END LOOP;
END $$;
-- Ensure analytical views respect underlying RLS policies.

ALTER VIEW public.cashflow_by_category
SET (security_invoker = true);

ALTER VIEW public.cashflow_monthly
SET (security_invoker = true);

ALTER VIEW public.expense_breakdown
SET (security_invoker = true);

ALTER VIEW public.vehicle_alerts
SET (security_invoker = true);

ALTER VIEW public.vehicle_profitability
SET (security_invoker = true);