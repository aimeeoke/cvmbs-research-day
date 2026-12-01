-- Oral review selections (Dec 1, 2026)
--
-- Backs the /admin/oral-review tool. Committee faculty log in, see the
-- auto-filtered list of oral candidates (poster-pref / no-pref /
-- undergrad / staff / prior-oral presenters pre-removed), and tick a
-- checkbox to tentatively award the oral slot. The table is just the
-- set of submissions currently selected — one row per selection.
-- Shared state: both committee members + admins see the same picks.
--
-- RLS: admin OR committee_member only (both read + write).

BEGIN;

CREATE TABLE oral_review_selections (
  submission_id UUID PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  selected_by   UUID REFERENCES profiles(id),
  selected_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE oral_review_selections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "oral_review_selections_read"
  ON oral_review_selections FOR SELECT
  USING (current_user_has_admin_access());

CREATE POLICY "oral_review_selections_write"
  ON oral_review_selections FOR ALL
  USING (current_user_has_admin_access())
  WITH CHECK (current_user_has_admin_access());

COMMIT;
