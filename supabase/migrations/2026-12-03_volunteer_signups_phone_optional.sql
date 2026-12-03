-- Volunteer signups cleanup (Dec 3, 2026)
--
-- Two fixes bundled together:
--
-- 1. Add the `display_name` column that an earlier draft of the original
--    migration was missing. Live sign-ups are currently failing with:
--      "Could not find the 'display_name' column of 'volunteer_signups'
--       in the schema cache"
--
-- 2. Drop the NOT NULL on `phone`. Committee decided Dec 3 to collect
--    only name + email for now to lower sign-up friction. The column
--    stays so we can start collecting again later without a schema change.

BEGIN;

-- ---- display_name ----
ALTER TABLE volunteer_signups ADD COLUMN IF NOT EXISTS display_name TEXT;

-- Backfill any orphan rows with a best-effort name from their profile.
UPDATE volunteer_signups vs
SET display_name = COALESCE(
  NULLIF(TRIM(CONCAT(p.first_name, ' ', p.last_name)), ''),
  p.full_name,
  'Volunteer'
)
FROM profiles p
WHERE vs.user_id = p.id
  AND (vs.display_name IS NULL OR vs.display_name = '');

-- Any stragglers get a placeholder so NOT NULL can be enforced.
UPDATE volunteer_signups SET display_name = 'Volunteer'
WHERE display_name IS NULL OR display_name = '';

ALTER TABLE volunteer_signups ALTER COLUMN display_name SET NOT NULL;

-- ---- phone ----
ALTER TABLE volunteer_signups ALTER COLUMN phone DROP NOT NULL;

COMMIT;
