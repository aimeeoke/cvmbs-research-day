-- Volunteer roles tweaks — Dec 24, 2026
--
-- 1) Add explicit backup_count column on volunteer_roles. Until now the
--    cap was implicit (min_count * 2 — i.e. equal primary + backup).
--    The Jan 23 award-reception setup role is 4 primary + 2 backup, not
--    4 + 4, so the cap needs to be expressable as (primary, backup)
--    independently. Existing rows get backup_count = min_count on
--    migration so their cap is unchanged.
--
-- 2) Rename "Sticker distribution" to "Swag distribution" on both the
--    morning and afternoon rows — committee decision to broaden what
--    the table hands out.
--
-- 3) Insert the Jan 23 · 3:45 – 4:30 pm reception setup role:
--    "Rearrange tables and add chairs for the award reception.",
--    min_count = 4, backup_count = 2, phase = saturday_afternoon,
--    sort_order = 230 (slots in after the 3:15 – 3:30 pm final poster
--    takedown and before the 5:30 – 6:00 pm pack-up).
--
-- Idempotent — safe to re-run.

BEGIN;

-- 1) backup_count column, back-filled to match the old implicit cap.
ALTER TABLE volunteer_roles
  ADD COLUMN IF NOT EXISTS backup_count INT;

UPDATE volunteer_roles
SET backup_count = min_count
WHERE backup_count IS NULL;

ALTER TABLE volunteer_roles
  ALTER COLUMN backup_count SET NOT NULL;

-- New rows must set backup_count explicitly rather than inheriting
-- whatever min_count they picked — forces the author to think about
-- the ratio.
ALTER TABLE volunteer_roles
  ALTER COLUMN backup_count SET DEFAULT 0;

-- Simple sanity CHECK (does not block the 0 default).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'volunteer_roles_backup_count_nonneg'
  ) THEN
    ALTER TABLE volunteer_roles
      ADD CONSTRAINT volunteer_roles_backup_count_nonneg
        CHECK (backup_count >= 0);
  END IF;
END
$$;

-- 2) Swag rename (matches on the exact description so re-running is safe).
UPDATE volunteer_roles
SET description = 'Swag distribution table (morning).'
WHERE description = 'Sticker distribution table (morning).';

UPDATE volunteer_roles
SET description = 'Swag distribution table (afternoon).'
WHERE description = 'Sticker distribution table (afternoon).';

-- 3) Insert the award-reception setup role. Guarded against re-runs by
-- checking for an existing row at sort_order 230 in the active event.
INSERT INTO volunteer_roles
  (event_id, phase, time_label, description, min_count, backup_count, sort_order)
SELECT e.id,
       'saturday_afternoon',
       'Jan 23 · 3:45 – 4:30 pm',
       'Rearrange tables and add chairs for the award reception.',
       4,
       2,
       230
FROM events e
WHERE e.is_active = true
  AND NOT EXISTS (
    SELECT 1 FROM volunteer_roles vr
    WHERE vr.event_id = e.id
      AND vr.sort_order = 230
  );

COMMIT;
