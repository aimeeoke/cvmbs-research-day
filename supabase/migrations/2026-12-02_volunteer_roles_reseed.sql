-- Volunteer roles — hard reset + reseed (Dec 2, 2026)
--
-- Why: the first run of 2026-12-01_volunteer_roles.sql appears to have
-- come from an earlier draft that used a 3-phase scheme
-- ('setup' / 'event' / 'cleanup'). The current code expects a 4-phase
-- scheme ('friday_afternoon' / 'saturday_morning' / 'saturday_afternoon'
-- / 'saturday_evening'), and /volunteer/event crashes trying to bucket
-- the old values.
--
-- Safe hard reset: delete all existing rows and reseed with the
-- authoritative 17 roles. ON DELETE CASCADE will also wipe any
-- volunteer_signups — that's acceptable at this stage (no publicized
-- sign-up yet). If sign-ups have landed, inspect them first with:
--   SELECT * FROM volunteer_signups;

BEGIN;

-- Widen the CHECK temporarily so the DELETE has nothing to validate
-- against. (ALTER TABLE ... DROP CONSTRAINT doesn't fail if missing.)
ALTER TABLE volunteer_roles DROP CONSTRAINT IF EXISTS volunteer_roles_phase_check;

-- Wipe stale data
DELETE FROM volunteer_roles;

-- Narrow the CHECK to the authoritative 4-phase set
ALTER TABLE volunteer_roles ADD CONSTRAINT volunteer_roles_phase_check
  CHECK (phase IN (
    'friday_afternoon',
    'saturday_morning',
    'saturday_afternoon',
    'saturday_evening'
  ));

-- Reseed — kept identical to 2026-12-01_volunteer_roles.sql so this
-- stays the single source of truth going forward.
INSERT INTO volunteer_roles (event_id, phase, time_label, description, min_count, sort_order)
SELECT e.id, phase, time_label, description, min_count, sort_order
FROM events e,
  (VALUES
    -- Friday afternoon (day before — poster setup)
    ('friday_afternoon',   'Jan 22 · afternoon',               'Pin numbers to poster boards and set up photo backdrop and remaining materials (meet at TMI).', 2, 10),
    -- Saturday morning (anything starting before 1:15 pm)
    ('saturday_morning',   'Jan 23 · 8:00 am',                 'Set up presenter sign-in, judge sign-in, organize swag for distribution. Includes the morning volunteer briefing on duties and details.', 2, 20),
    ('saturday_morning',   'Jan 23 · 9:00 am',                 'Assist presenters with hanging posters (tall volunteers preferred).', 2, 30),
    ('saturday_morning',   'Jan 23 · 9:00 am',                 'Load presentations onto laptop — Boardroom.', 1, 40),
    ('saturday_morning',   'Jan 23 · 9:00 am',                 'Load presentations onto laptop — Auditorium.', 1, 50),
    ('saturday_morning',   'Jan 23 · 9:00 am',                 'Check in presenters and undergraduate judges.', 2, 60),
    ('saturday_morning',   'Jan 23 · 10:00 am',                'Check in Session I presenters and judges.', 2, 70),
    ('saturday_morning',   'Jan 23 · 10:45 am',                'Poster removal from undergraduate session and hanging of Session I posters (tall volunteers preferred).', 2, 80),
    ('saturday_morning',   'Jan 23 · 9:00 am – 1:00 pm',       'Sticker distribution table (morning).', 2, 90),
    ('saturday_morning',   'Jan 23 · 11:00 am – 1:00 pm',      'Session I room moderator — Auditorium. Keep time, signal speakers when time is short, help with AV issues, make sure judges are present at session start and alert the committee if not.', 1, 100),
    ('saturday_morning',   'Jan 23 · 11:00 am – 1:00 pm',      'Session I room moderator — Boardroom. Keep time, signal speakers when time is short, help with AV issues, make sure judges are present at session start and alert the committee if not.', 1, 110),
    ('saturday_morning',   'Jan 23 · 1:00 – 1:15 pm',          'Session I poster removal and hanging of Session II posters.', 2, 120),
    ('saturday_morning',   'Jan 23 · 1:00 – 3:15 pm',          'Sticker distribution table (afternoon).', 2, 130),
    -- Saturday afternoon (starting 1:15 pm or later, except pack-up)
    ('saturday_afternoon', 'Jan 23 · 1:15 – 3:15 pm',          'Session II room moderator — Auditorium (same duties as Session I moderator).', 1, 200),
    ('saturday_afternoon', 'Jan 23 · 1:15 – 3:15 pm',          'Session II room moderator — Boardroom (same duties as Session I moderator).', 1, 210),
    ('saturday_afternoon', 'Jan 23 · 3:15 – 3:30 pm',          'Final poster removal and take-down of poster numbers and pins from the boards.', 3, 220),
    -- Saturday evening (pack-up)
    ('saturday_evening',   'Jan 23 · 5:30 – 6:00 pm',          'Pack up remaining materials, recover room laptops, and help transport everything to the committee vehicle.', 2, 300)
  ) AS seed(phase, time_label, description, min_count, sort_order)
WHERE e.is_active = true;

COMMIT;
