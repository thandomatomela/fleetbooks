DO $$
DECLARE
    target_table TEXT;
    p RECORD;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'transactions',
        'accounts',
        'reconciliations',
        'loans',
        'payslips',
        'categorization_rules'
    ]
    LOOP
        FOR p IN
            SELECT policyname
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = target_table
              AND roles = ARRAY['authenticated']::name[]
        LOOP
            EXECUTE format(
                'DROP POLICY %I ON public.%I',
                p.policyname,
                target_table
            );
        END LOOP;

        EXECUTE format($policy$
            CREATE POLICY finance_role_access
            ON public.%I
            FOR ALL
            TO authenticated
            USING (
                public.current_user_role()
                IN ('Admin', 'Accountant')
            )
            WITH CHECK (
                public.current_user_role()
                IN ('Admin', 'Accountant')
            )
        $policy$, target_table);
    END LOOP;
END $$;
-- Restrict direct access to the driver reminder queue.

DROP POLICY IF EXISTS authenticated_read_driver_reminder_queue
ON public.driver_reminder_queue;

DROP POLICY IF EXISTS authenticated_write_driver_reminder_queue
ON public.driver_reminder_queue;

CREATE POLICY admin_reminder_queue_access
ON public.driver_reminder_queue
FOR ALL
TO authenticated
USING (public.current_user_role() = 'Admin')
WITH CHECK (public.current_user_role() = 'Admin');