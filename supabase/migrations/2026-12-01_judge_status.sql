-- Judge-registration status (Dec 1, 2026)
--
-- Admin/committee review each judge sign-up and mark it:
--   * pending  (default on insert) — not yet reviewed
--   * approved — confirmed as a primary judge
--   * backup   — on standby in case a primary can't make it
--   * declined — not needed / not a match
--
-- The judge sees their status on return visits to /judge, which cuts
-- down on panic re-signups.

BEGIN;

ALTER TABLE judge_registrations
  ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
  CHECK (status IN ('pending','approved','backup','declined'));

ALTER TABLE judge_registrations
  ADD COLUMN status_set_by UUID REFERENCES profiles(id);

ALTER TABLE judge_registrations
  ADD COLUMN status_set_at TIMESTAMPTZ;

-- The self-update policy is kept permissive so judges can still edit
-- their registration — but the server actions never touch the status
-- column on a user-initiated update. Only /admin/volunteers writes it.

COMMIT;
