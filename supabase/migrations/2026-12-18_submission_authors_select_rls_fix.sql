-- Split submission_authors RLS into separate SELECT + write policies.
--
-- The policy shipped in 2026-09-30_committee_role.sql used FOR ALL, which gates
-- reads and writes with the same clause:
--
--   current_user_can_access_submission(submission_id)
--   AND (admin OR submission.status IN ('draft','submitted'))
--
-- The intent of the status clause was to block non-admins from WRITING to
-- finalized or withdrawn rows. But because the policy was FOR ALL, that clause
-- also gated SELECT — so a mentor or presenter opening a finalized/withdrawn
-- abstract got ZERO author rows back from PostgREST, silently. The parent
-- submission row was still visible (submissions_access_read doesn't gate on
-- status), so title/abstract/funding/etc. rendered correctly while presenter
-- name, mentor names, and coauthors all appeared blank.
--
-- Worse: if the mentor "fixed" the blank form by typing a name and saving, the
-- status was already draft/submitted in all real cases (the finalized block was
-- the misdiagnosis), and persistSubmission's DELETE+INSERT then wiped the real
-- author rows in the DB.
--
-- Fix: split the FOR ALL into FOR SELECT (gated only by the access-helper,
-- matching submissions_access_read semantics) and separate FOR INSERT / UPDATE
-- / DELETE policies that keep the status restriction so non-admins still can't
-- write to finalized rows.
--
-- Safe to run independently; no data migration needed.

BEGIN;

DROP POLICY IF EXISTS "submission_authors_access_all" ON submission_authors;

-- Anyone who can read the parent submission can read its authors.
CREATE POLICY "submission_authors_select" ON submission_authors FOR SELECT
  USING (current_user_can_access_submission(submission_id));

-- Writes stay gated by status for non-admins/non-committee.
CREATE POLICY "submission_authors_insert" ON submission_authors FOR INSERT
  WITH CHECK (
    current_user_can_access_submission(submission_id)
    AND (
      current_user_has_admin_access()
      OR EXISTS (
        SELECT 1 FROM submissions s
        WHERE s.id = submission_id AND s.status IN ('draft','submitted')
      )
    )
  );

CREATE POLICY "submission_authors_update" ON submission_authors FOR UPDATE
  USING (
    current_user_can_access_submission(submission_id)
    AND (
      current_user_has_admin_access()
      OR EXISTS (
        SELECT 1 FROM submissions s
        WHERE s.id = submission_id AND s.status IN ('draft','submitted')
      )
    )
  )
  WITH CHECK (
    current_user_can_access_submission(submission_id)
    AND (
      current_user_has_admin_access()
      OR EXISTS (
        SELECT 1 FROM submissions s
        WHERE s.id = submission_id AND s.status IN ('draft','submitted')
      )
    )
  );

CREATE POLICY "submission_authors_delete" ON submission_authors FOR DELETE
  USING (
    current_user_can_access_submission(submission_id)
    AND (
      current_user_has_admin_access()
      OR EXISTS (
        SELECT 1 FROM submissions s
        WHERE s.id = submission_id AND s.status IN ('draft','submitted')
      )
    )
  );

COMMIT;
