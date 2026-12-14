-- Link free-text submission_authors rows to the CVMBS faculty roster
-- by name match (middle-initial tolerant).
--
-- Problem: when a submitter typed a mentor name instead of using the
-- Faculty picker (e.g. "Carleigh E. Fedorka" instead of the roster entry
-- "Carleigh Fedorka"), the submission_authors row has faculty_id = NULL.
-- Those rows don't grant mentor access via the faculty-link RLS path, so
-- the mentor can log in and see nothing.
--
-- This migration:
--   1. Adds normalize_person_name() — lowercases, drops single-letter
--      tokens (middle initials), and collapses whitespace.
--   2. Safety-checks the active faculty roster for normalized-name
--      collisions. Aborts if found so we don't silently mis-link anyone.
--   3. Updates every unlinked submission_authors row whose normalized
--      display_name matches an active faculty row's normalized full_name.
--
-- Scope: only rows where BOTH profile_id AND faculty_id are NULL. Never
-- overwrites an existing explicit link. Runs for all roles (mentor + author +
-- presenter) — any faculty-roster match improves RLS-driven access.

-- ============================================
-- 1. Helper: normalize a person name for matching
-- ============================================
CREATE OR REPLACE FUNCTION normalize_person_name(name TEXT)
RETURNS TEXT AS $$
  SELECT CASE
    WHEN name IS NULL OR TRIM(name) = '' THEN NULL
    ELSE NULLIF(
      LOWER(TRIM(
        COALESCE(
          (SELECT string_agg(t, ' ')
           FROM unnest(
             string_to_array(
               regexp_replace(TRIM(name), '\s+', ' ', 'g'),
               ' '
             )
           ) AS t
           WHERE LENGTH(regexp_replace(t, '\.', '', 'g')) > 1),
          ''
        )
      )),
      ''
    )
  END;
$$ LANGUAGE sql IMMUTABLE;

-- ============================================
-- 2. Safety: abort if two active faculty collapse to the same normalized name
-- ============================================
DO $$
DECLARE
  dup_rec RECORD;
  dup_text TEXT := '';
BEGIN
  FOR dup_rec IN
    SELECT normalize_person_name(full_name) AS norm,
           string_agg(full_name, ', ') AS names
    FROM faculty
    WHERE is_active = TRUE
      AND normalize_person_name(full_name) IS NOT NULL
    GROUP BY normalize_person_name(full_name)
    HAVING COUNT(*) > 1
  LOOP
    dup_text := dup_text || format('[%s → %s] ', dup_rec.norm, dup_rec.names);
  END LOOP;

  IF dup_text <> '' THEN
    RAISE EXCEPTION 'Faculty normalization collision — manual disambiguation needed: %', dup_text;
  END IF;
END $$;

-- ============================================
-- 3. Backfill free-text author/mentor rows
-- ============================================
DO $$
DECLARE
  updated_count INTEGER;
BEGIN
  WITH matches AS (
    SELECT sa.id AS sa_id, f.id AS faculty_id
    FROM submission_authors sa
    JOIN faculty f
      ON normalize_person_name(sa.display_name) = normalize_person_name(f.full_name)
    WHERE sa.faculty_id IS NULL
      AND sa.profile_id IS NULL
      AND f.is_active = TRUE
      AND normalize_person_name(sa.display_name) IS NOT NULL
  )
  UPDATE submission_authors sa
  SET faculty_id = m.faculty_id
  FROM matches m
  WHERE sa.id = m.sa_id;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RAISE NOTICE 'Freetext backfill: linked % submission_authors rows to faculty.', updated_count;
END $$;
