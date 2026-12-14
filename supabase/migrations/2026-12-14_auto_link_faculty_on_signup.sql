-- Auto-link the faculty roster to profiles at signup time.
--
-- Problem: when a submitter picks a faculty mentor from the CVMBS roster,
-- submission_authors.faculty_id points at the faculty row. RLS grants that
-- mentor read/write via faculty.profile_id = auth.uid(). But faculty.profile_id
-- was never populated — the original handle_new_user() only inserted into
-- profiles. Result: a faculty mentor can sign in but see none of the
-- abstracts that list them.
--
-- This migration:
--   1. Extends handle_new_user() to UPDATE faculty.profile_id whenever a
--      new signup's email matches an unclaimed faculty row.
--   2. Backfills every existing profile ↔ faculty pair where the emails
--      already match. Idempotent — only touches rows where profile_id IS NULL.

-- ============================================
-- 1. Signup trigger: also claim a matching faculty row
-- ============================================
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_first TEXT := NULLIF(TRIM(NEW.raw_user_meta_data->>'first_name'), '');
  v_last  TEXT := NULLIF(TRIM(NEW.raw_user_meta_data->>'last_name'),  '');
  v_full  TEXT := NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'),  '');
BEGIN
  INSERT INTO public.profiles (id, email, first_name, last_name, full_name)
  VALUES (
    NEW.id,
    LOWER(NEW.email),
    v_first,
    v_last,
    COALESCE(v_full, TRIM(CONCAT_WS(' ', v_first, v_last)), '')
  )
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.faculty
  SET profile_id = NEW.id
  WHERE LOWER(email) = LOWER(NEW.email)
    AND profile_id IS NULL;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- 2. Backfill existing signups
-- ============================================
DO $$
DECLARE
  linked_now INTEGER;
BEGIN
  UPDATE public.faculty f
  SET profile_id = p.id
  FROM public.profiles p
  WHERE LOWER(f.email) = LOWER(p.email)
    AND f.profile_id IS NULL;

  GET DIAGNOSTICS linked_now = ROW_COUNT;
  RAISE NOTICE 'Backfill: linked % faculty rows to existing profiles.', linked_now;
END $$;
