-- Drop leaderboard_config.split_mode (Dec 28, 2026)
--
-- The split_mode knob controlled how computeDepartmentCredit distributed
-- per-abstract points across multiple CVMBS mentor departments:
--   * 'equal_by_department' — equal shares per distinct dept
--   * 'by_mentor' — proportional to mentor count
--
-- Both modes were retired when the credit function was rewritten to credit
-- Faculty Mentor 1's department only. No splitting, no mode. Column is dead
-- after that code ships; this migration cleans it up.
--
-- Safe to run anytime after the Dec 28 code deploy — the new code doesn't
-- read split_mode. If run BEFORE the code deploy, the admin leaderboard
-- config page breaks (it still tries to read + write this column).
-- Deploy order: code first, then this migration.

ALTER TABLE leaderboard_config DROP COLUMN IF EXISTS split_mode;
