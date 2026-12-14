# Mentor access overhaul — Dec 14, 2026

## What happened

Audit of the mentor-review workflow for Research Day 2027 found that mentors
listed on submitted abstracts couldn't actually see their mentees' work when
they logged in. Root cause was three overlapping gaps in how mentor identity
flows from the submit form → the DB → RLS. All three were patched the same
day, and the review-request email went out successfully to ~100 mentors.

This doc exists so the 2027-planning session (summer/fall 2027, probably)
doesn't rediscover the same gaps.

---

## The three gaps patched

### Gap 1 — `faculty.profile_id` never auto-populated

RLS helper `current_user_can_access_submission()` grants mentor access via
`faculty.profile_id = auth.uid()`. The original `handle_new_user` trigger
only inserted into `profiles` — it never claimed the matching faculty row.
So every CVMBS-faculty mentor who picked a presenter from the roster was
locked out of their own mentees' abstracts.

**Fixed by:** migration `2026-12-14_auto_link_faculty_on_signup.sql`.
Extends `handle_new_user` to `UPDATE faculty SET profile_id = NEW.id WHERE
LOWER(email) = LOWER(NEW.email)`, plus one-time backfill for existing pairs.

### Gap 2 — free-text mentor names orphaned

When a submitter typed a mentor's name instead of picking from the roster
(e.g. "Carleigh E. Fedorka" vs. roster entry "Carleigh Fedorka"), the
resulting `submission_authors` row had `faculty_id = NULL`. RLS path 5
(faculty link) couldn't fire for those rows.

**Fixed by:** migration `2026-12-14_backfill_freetext_faculty_links.sql`.
Adds `normalize_person_name()` (lowercase, drops single-letter middle
initials, collapses whitespace), safety-checks for ambiguous name
collisions, then links any unlinked mentor rows whose normalized
`display_name` matches a faculty row's normalized `full_name`.

### Gap 3 — real-world data drift

- 6 CVMBS faculty weren't in the roster at all (Lappin, Spencer John,
  VandeWoude, Thomas Johnson, Charles Breeze, Stuart Tobet).
- 8 null-email mentor rows needed email backfill per manual review.
- 5 faculty rows had the wrong email in the roster entirely (Rick McCosh is
  actually Richard; Kelly Hall is KHall.Wilke; Marlis Rezende is
  Marlis.De_Rezende; Jason Bleedorn is J.Bleedorn; Sean Boland uses the
  @rams.colostate.edu student domain).

**Fixed by:** `2026-12-14_mentor_access_data_cleanup.sql` and
`2026-12-14_mentor_email_corrections.sql`.

---

## Build these in from day 1 for 2027

1. **Enforce picker-or-email on every mentor slot in the submit form.**
   Picker-mode mentors can't save unless they actually clicked a roster
   suggestion (reject typed-but-not-picked). "Not listed" mentors can't
   save without an email. Both rules already live in `submit-form.tsx` after
   the Dec 14 byline rework — just don't regress them.

2. **Carry the faculty auto-link trigger forward if the DB is rebuilt.**
   If 2027 setup wipes and re-runs `supabase/schema.sql`, the faculty-link
   UPDATE in `handle_new_user` needs to come forward. Consider promoting
   `2026-12-14_auto_link_faculty_on_signup.sql`'s trigger body into the
   base schema so it's the default from the first run.

3. **Capture faculty email on picker-mode mentor rows (belt-and-suspenders).**
   Today the picker only stores `faculty_id`. If we ALSO stamp
   `submission_authors.email` from the roster at save time, RLS path 4
   (email-match) becomes a safety net even when the faculty-link path has a
   problem. One-line change in `submit-authors.tsx` + `actions.ts`.

4. **Pre-event mentor audit.** Run the "nudge list" query 1–2 weeks before
   the review-request email so we spot unlinkable mentors while there's
   still time to fix data. Query lives in this session's transcript — save
   under `tasks/queries/mentor-nudge-audit.sql` if we use it again.

5. **Separate "listed as mentor" from "has review access."** The current
   design implicitly grants platform access to anyone named as a mentor.
   On 2026-12-14 we punted — the 7 "External to CSU, not adding review
   access" people just happen to not get emailed, but the access affordance
   exists if they ever sign up. The clean fix is `allow_review_access
   BOOLEAN DEFAULT TRUE` on `submission_authors` with RLS paths 3/4/5
   gated on it, plus an admin checkbox in `/admin/abstracts/[id]`.

6. **External-to-CSU mentors should be a distinct submit-form category.**
   A mentor at RedSage Vets, Nebraska, Hirosaki, Montréal, etc. doesn't
   need an account and shouldn't ambiently get one. Add a "listed in byline
   only, no review access" mentor mode that bypasses the email requirement
   and skips access provisioning entirely.

7. **Admin UI for mentor-review management.** The 2026 flow was
   SQL-in-editor + mail-merge-by-CSV. It worked but it was manual. A
   `/admin/mentors` page should list every mentor across submissions with
   signed-in status, abstract counts, and a one-click resend-nudge button.

---

## Reusable patterns to keep

### `normalize_person_name()`

Postgres function from `2026-12-14_backfill_freetext_faculty_links.sql`.
Lowercases a name, drops single-letter tokens (middle initials), collapses
whitespace. Useful anywhere you're matching a hand-typed name to a roster
entry. Doesn't handle edge cases like "Van Dyke" or "J.K. Rowling" style
multi-token initials — those still need manual review.

### Mentor review export

The "one row per mentor-mentee pairing, sorted by mentor last name" SQL
from this session. Columns we settled on: mentor, mentor_email, mentor_role,
mentee, mentee_email, research_category, career_stage, title (HTML-stripped),
funding_source, status, edit_link. Sort by mentor last name → first name
→ presenter so each mentor can scan their own section + Ctrl-F for missing
mentees.

### Access-path debug query

The `via_submitter / via_profile / via_email / via_faculty_link` CTE from
this session. Pastes into Supabase SQL editor with a `<PROFILE_ID>`
placeholder; tells you exactly which RLS path (if any) would fire for a
given user against each submission. Save this one for any future "I can't
see my abstracts" support request.

---

## Deferred to future sessions

- [ ] Role-based access gate (`allow_review_access` flag + RLS change).
- [ ] Teach submit form to stamp `faculty.email` into
  `submission_authors.email` on picker-mode mentor save.
- [ ] `/admin/mentors` dashboard.
- [ ] Post-2026 cleanup: the uncommitted email-corrections migration and
  the `.gitignore` tweak for `dev-server.log`.

---

## Sources

Full conversation transcript, Dec 14, 2026 session. Migrations added that
day:

- `2026-12-14_auto_link_faculty_on_signup.sql`
- `2026-12-14_backfill_freetext_faculty_links.sql`
- `2026-12-14_mentor_access_data_cleanup.sql`
- `2026-12-14_mentor_email_corrections.sql`

CSV of the Dec 14 mentor nudge-list review lives at
`docs/SupabaseMentor_14Dec26.csv` (gitignored, local-only).
