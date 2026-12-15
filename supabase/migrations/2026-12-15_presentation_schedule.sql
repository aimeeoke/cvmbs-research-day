-- Presentation schedule (Dec 15, 2026)
--
-- Admin-populated per-abstract schedule assignments: which session,
-- and what presentation number. Session time (e.g. "11:00 am - 1:00 pm")
-- is DERIVED from assigned_session in app code -- not stored -- since
-- every talk in a given session shares the same window. Keeping time
-- out of the schema means admins only have to pick/type one session
-- value per abstract.
--
-- Session values (free text, no CHECK -- admin can override if a room
-- is renamed or a special session is added):
--   Poster:   "Undergraduate", "Session I", "Session II"
--   Oral:     "Session I - Boardroom", "Session I - Auditorium",
--             "Session II - Boardroom", "Session II - Auditorium"
--
-- events.schedule_released_at: same release-gate pattern as
-- assignments_released_at. NULL = presenters still see "To be
-- announced"; non-null = they see the assigned session/time/number.

BEGIN;

ALTER TABLE submissions
  ADD COLUMN IF NOT EXISTS assigned_session TEXT,
  ADD COLUMN IF NOT EXISTS presentation_number TEXT;

COMMENT ON COLUMN submissions.assigned_session IS
  'Admin-set session assignment. Poster values: Undergraduate | Session I | Session II. '
  'Oral values: Session I - Boardroom | Session I - Auditorium | Session II - Boardroom | '
  'Session II - Auditorium. Time is derived from this in app code.';

COMMENT ON COLUMN submissions.presentation_number IS
  'Admin-set free-text presentation identifier (e.g. "1A-3" for an oral talk slot, '
  '"P47" for a poster number).';

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS schedule_released_at TIMESTAMPTZ;

COMMENT ON COLUMN events.schedule_released_at IS
  'Set by admin once per-abstract session/time/number assignments are finalized. '
  'NULL = not released; presenters still see "To be announced" in Presentation '
  'details. Non-null = released; presenters see their session, derived time, and '
  'presentation number. Individual fields can still be blank per-abstract after '
  'release -- those stay as "To be announced".';

COMMIT;
