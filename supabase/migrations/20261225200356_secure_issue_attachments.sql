-- Make the attachment bucket private.
UPDATE storage.buckets
SET public = false
WHERE id = 'issue-attachments';

-- Remove unrestricted storage policies.
DROP POLICY IF EXISTS issue_attachments_read
ON storage.objects;

DROP POLICY IF EXISTS issue_attachments_write
ON storage.objects;

DROP POLICY IF EXISTS issue_attachments_update
ON storage.objects;

DROP POLICY IF EXISTS issue_attachments_delete
ON storage.objects;

-- Admin and Accountant may retrieve attachments.
CREATE POLICY issue_attachments_finance_read
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'issue-attachments'
    AND public.current_user_role()
        IN ('Admin', 'Accountant')
);

-- Only Admin may upload attachments.
CREATE POLICY issue_attachments_admin_write
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'issue-attachments'
    AND public.current_user_role() = 'Admin'
);

-- Only Admin may delete attachments.
CREATE POLICY issue_attachments_admin_delete
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'issue-attachments'
    AND public.current_user_role() = 'Admin'
);
-- Remove existing unrestricted metadata policies.
DROP POLICY IF EXISTS issue_attachments_select_authenticated
ON public.issue_attachments;

DROP POLICY IF EXISTS issue_attachments_insert_authenticated
ON public.issue_attachments;

DROP POLICY IF EXISTS issue_attachments_delete_authenticated
ON public.issue_attachments;

-- Admin and Accountant may read attachment metadata.
CREATE POLICY attachment_metadata_finance_read
ON public.issue_attachments
FOR SELECT
TO authenticated
USING (
    public.current_user_role()
    IN ('Admin', 'Accountant')
);

-- Only Admin may create attachment metadata.
CREATE POLICY attachment_metadata_admin_insert
ON public.issue_attachments
FOR INSERT
TO authenticated
WITH CHECK (
    public.current_user_role() = 'Admin'
);

-- Only Admin may delete attachment metadata.
CREATE POLICY attachment_metadata_admin_delete
ON public.issue_attachments
FOR DELETE
TO authenticated
USING (
    public.current_user_role() = 'Admin'
);