-- Assignments released (Dec 14, 2026)
--
-- Two changes to let the committee hand oral/poster assignments to
-- presenters through the portal:
--
-- 1) events.assignments_released_at
--    Nullable timestamp. NULL = not released (presenters still see their
--    preferred-format radios and can edit). Non-null = released (the
--    presenter portal reveals the Oral/Poster assignment and the preferred-
--    format radios lock on the submit form).
--
-- 2) RLS SELECT policy on oral_review_selections
--    The existing policies (2026-12-01_oral_review_selections.sql) restrict
--    read + write to admin OR committee_member. We add a second SELECT
--    policy — unioned with the admin one — that lets presenters (and
--    mentors / submitters, via current_user_can_access_submission) read
--    the row for their own submission ONLY after the event's
--    assignments_released_at is set. Absence of a row for their submission
--    still means "Poster"; the derivation lives in app code.

BEGIN;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS assignments_released_at TIMESTAMPTZ;

COMMENT ON COLUMN events.assignments_released_at IS
  'Set by admin once the committee has finalized oral/poster assignments. '
  'NULL = not released; presenters still see preferred-format radios. '
  'Non-null = released; presenters see their Oral/Poster assignment and '
  'preferred-format radios lock.';

CREATE POLICY "oral_review_selections_presenter_read_after_release"
  ON oral_review_selections FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM submissions s
      JOIN events    e ON e.id = s.event_id
      WHERE s.id = oral_review_selections.submission_id
        AND e.assignments_released_at IS NOT NULL
        AND current_user_can_access_submission(s.id)
    )
  );

COMMIT;
