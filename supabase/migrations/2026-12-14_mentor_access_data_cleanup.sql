-- Pre-email data cleanup: give the mentors identified in
-- docs/SupabaseMentor_14Dec26.csv a working RLS path to their mentee
-- abstracts BEFORE the 14 Dec review-request email goes out.
--
-- Strategy per category:
--   * CVMBS-faculty mentors who were never in the roster → INSERT new
--     faculty rows, then backfill submission_authors.faculty_id.
--   * Null-email mentor rows we now have an email for → UPDATE the row's
--     email so RLS path 4 (email-match) fires at signup.
--   * Everyone else → already covered by the two migrations earlier today.
--
-- Not touched (deliberately — see trailing note on role-based access):
--   * External-to-CSU mentors flagged "not adding review access".
--   * CSU-other mentors flagged "not adding review access".
--   * Query-output "duplicate" rows (same person, multiple abstracts) —
--     they'll collapse into one row in the nudge-list query once faculty_id
--     and email are consistent across their submission_authors rows.

-- ============================================
-- 1. Add missing CVMBS faculty
-- ============================================
-- Michael Lappin, Spencer John, Sue VandeWoude, Thomas Johnson all have
-- confirmed emails from the CSV. Charles Breeze and Stuart Tobet had no
-- email on the mentor rows; emails below follow the firstname.lastname@
-- colostate.edu convention. VERIFY those two before/after running — if
-- wrong, UPDATE them directly in Supabase and re-run step 3.
INSERT INTO faculty (full_name, email, is_active) VALUES
  ('Michael Lappin',  'michael.lappin@colostate.edu',   TRUE),
  ('Spencer John',    'john.spencer@colostate.edu',     TRUE),
  ('Sue VandeWoude',  'sue.vandewoude@colostate.edu',   TRUE),
  ('Thomas Johnson',  'thomas.e.johnson@colostate.edu', TRUE),
  ('Charles Breeze',  'charles.breeze@colostate.edu',   TRUE),
  ('Stuart Tobet',    'stuart.tobet@colostate.edu',     TRUE)
ON CONFLICT (email) DO NOTHING;

-- ============================================
-- 2. Backfill submission_authors.faculty_id by EMAIL
-- ============================================
-- Picks up any unlinked row whose email already matches a faculty row.
-- Catches "Thomas Johnson" rows (email matches "Tom Johnson" faculty
-- entry; names don't normalize to the same string) and anyone else with
-- a similar name/email mismatch.
DO $$
DECLARE
  linked_by_email INTEGER;
BEGIN
  UPDATE submission_authors sa
  SET faculty_id = f.id
  FROM faculty f
  WHERE sa.faculty_id IS NULL
    AND sa.profile_id IS NULL
    AND sa.email IS NOT NULL
    AND f.email IS NOT NULL
    AND LOWER(sa.email) = LOWER(f.email)
    AND f.is_active = TRUE;

  GET DIAGNOSTICS linked_by_email = ROW_COUNT;
  RAISE NOTICE 'Linked % submission_authors rows to faculty via email match.', linked_by_email;
END $$;

-- ============================================
-- 3. Backfill submission_authors.faculty_id by NAME (new faculty only)
-- ============================================
-- For Charles Breeze and Stuart Tobet, whose mentor rows have null email.
-- Reuses normalize_person_name() from the earlier 2026-12-14 migration.
DO $$
DECLARE
  linked_by_name INTEGER;
BEGIN
  UPDATE submission_authors sa
  SET faculty_id = f.id
  FROM faculty f
  WHERE sa.faculty_id IS NULL
    AND sa.profile_id IS NULL
    AND sa.display_name IS NOT NULL
    AND f.is_active = TRUE
    AND f.email IN (
      'charles.breeze@colostate.edu',
      'stuart.tobet@colostate.edu'
    )
    AND normalize_person_name(sa.display_name) = normalize_person_name(f.full_name);

  GET DIAGNOSTICS linked_by_name = ROW_COUNT;
  RAISE NOTICE 'Linked % submission_authors rows to Breeze/Tobet via name match.', linked_by_name;
END $$;

-- ============================================
-- 4. Backfill email on null-email mentor rows
-- ============================================
-- Each UPDATE: match by lowercased exact display_name, only touch rows
-- where email IS NULL. ILIKE used to be tolerant of extra whitespace,
-- but the comparison is name-exact (not substring).

-- Typo-corrected / previously-unidentified CSU emails:
UPDATE submission_authors SET email = 'aydin.guzeloglu@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'aydin guzeloglu'       AND email IS NULL;
UPDATE submission_authors SET email = 'rebecca.makii@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'becca makii'           AND email IS NULL;
UPDATE submission_authors SET email = 'luisa.nieto_ramirez@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'luisa nieto ramirez'   AND email IS NULL;
UPDATE submission_authors SET email = 'tom.larocca@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'tom larocca'           AND email IS NULL;
UPDATE submission_authors SET email = 'travis.bailey@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'travis bailey'         AND email IS NULL;

-- "Merge with profile with email" cases — same person on another abstract
-- already had the email captured. Set it here so ALL their mentor rows
-- share the same identity.
UPDATE submission_authors SET email = 'andres.bonilla@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'andres bonilla'        AND email IS NULL;
UPDATE submission_authors SET email = 'payton.schneider@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'payton schneider'      AND email IS NULL;
UPDATE submission_authors SET email = 'phillida.charley@colostate.edu'
  WHERE LOWER(TRIM(display_name)) = 'phillida charley'      AND email IS NULL;

-- ============================================
-- 5. Summary
-- ============================================
DO $$
DECLARE
  unlinked_mentors INTEGER;
BEGIN
  SELECT COUNT(*) INTO unlinked_mentors
  FROM submission_authors
  WHERE is_mentor = TRUE
    AND faculty_id IS NULL
    AND profile_id IS NULL
    AND email IS NULL;

  RAISE NOTICE 'Mentor rows still without any identity link after cleanup: %', unlinked_mentors;
END $$;
