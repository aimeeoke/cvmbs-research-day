-- Volunteer sign-ups (Dec 1, 2026)
--
-- One row per person-per-role. Sign-up order is used by the UI to label
-- primary vs. backup slots (first min_count = primary, next min_count =
-- backup, 2× min_count hard cap enforced in the server action).
--
-- Phone number is collected at sign-up but only surfaced on
-- /admin/volunteers — the public /volunteer/event page only renders
-- first + last names. We enforce privacy in the server queries, not via
-- column-level RLS (Postgres RLS is row-level only).
--
-- RLS:
--   * Owner can read + insert + delete own row
--   * Admin/committee can read + delete anyone's row
--   * No public read — the public page uses the server component with
--     the secret key and selects only safe columns to send to the browser

BEGIN;

CREATE TABLE volunteer_signups (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id      UUID NOT NULL REFERENCES volunteer_roles(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  phone        TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_id, user_id)
);

CREATE INDEX idx_volunteer_signups_role ON volunteer_signups(role_id, created_at);
CREATE INDEX idx_volunteer_signups_user ON volunteer_signups(user_id);

ALTER TABLE volunteer_signups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "volunteer_signups_self_read" ON volunteer_signups FOR SELECT
  USING (user_id = auth.uid() OR current_user_has_admin_access());

CREATE POLICY "volunteer_signups_self_insert" ON volunteer_signups FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "volunteer_signups_self_delete" ON volunteer_signups FOR DELETE
  USING (user_id = auth.uid() OR current_user_has_admin_access());

COMMIT;
