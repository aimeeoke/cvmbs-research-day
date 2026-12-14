-- Add a free-text byline to submissions.
--
-- Shape: the Authors section on /submit still captures per-row structured
-- data (presenter, coauthors, up to 3 mentors) — that drives mentor-access
-- RLS and Green Labs cert attribution. The byline is a SEPARATE free-text
-- field a submitter can edit to control exactly how the author line reads
-- in the printed program / abstract directory. Prepopulated client-side
-- from the structured authors, but not kept in sync — once a submitter
-- edits it, their edit sticks.
--
-- Nullable because every existing row predates this column. UI falls back
-- to computing a suggestion from authors when NULL.

ALTER TABLE submissions
  ADD COLUMN IF NOT EXISTS byline TEXT;
