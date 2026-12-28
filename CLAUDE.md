# CVMBS Research Day Platform

A unified conference management platform for Colorado State University's College of Veterinary Medicine and Biomedical Sciences Research Day.

**Target Event:** Research Day 2027 (V1 was used for 2026, which concluded successfully)

---

## Progress & Next Steps

### ▶️ Resume HERE — Dec 28, 2026 (badge stickers + scheduling tally + poster-number bulk load + dependabot sweep)

Four-day arc (Dec 25 → 28). Working tree clean, origin/main at `f3385f5`,
Dependabot alerts at 0 as of push time. One Supabase migration ran
during the arc (`2026-12-27_load_poster_numbers.sql`). No untracked
files.

**Shipped in order:**

1. **Badge sticker tooling — three surfaces** (`9e71146`, `c264d54`,
   `7b7c8d5`).
   - New shared helper `src/lib/leaderboard/abstract-effective-achievements.ts`
     computes `(per-abstract compute + attendance - overrides)` in one
     place so `/admin/badges`, `/admin/badges/[id]`, and `/submit`
     stay in agreement. Green Ambassador is intentionally NOT in this
     helper — it's a per-author cert cross-reference, handled only by
     `presenter-achievements.ts` for the `/achievements` page.
   - `/admin/badges` index got a top **"Stickers to order"** card that
     groups every catalog badge by family (Timing / Content / Boss
     battles / Author list / Affiliations / Funding / Attendance /
     Green Labs / Day-of), shows a count per design, dims zero-count
     entries. This is the *print-order* surface — read it when
     deciding which sticker designs to actually order and how many.
   - The abstracts list on that same page went through TWO iterations
     this session. First landed as a richer row (Presenter + title +
     status + badge count + emoji row + override count + action), but
     the emoji row + wide columns pushed rows to ~400px tall each.
     **Final shape is a compact two-column alphabetical table**
     (Presenter linked, Status pill) sorted by last name — matches
     `/admin/abstracts` and `/admin/scheduling`. Presenter name is a
     link to the per-abstract review page (that's where grant/revoke
     lives). Title is kept as a tooltip on the presenter cell, not a
     visible column. **If anyone's tempted to add columns back here —
     don't.** The user explicitly asked for two columns.
   - `/admin/badges/[id]` review page got a top **"Stickers earned"**
     chip row above the family-by-family list. Grant/revoke buttons
     and keyword-hit panels below are unchanged (user explicitly
     called out they like seeing the keyword hits).
   - `/submit?id=...` got an **"Stickers earned"** section below
     Presentation details, rendered as emoji+label chips. Driven by
     server-computed `earnedAchievements` prop so each presenter can
     see what their abstract has unlocked. Prop is conditional — only
     rendered when passed — so the admin abstract review (which also
     uses `SubmitForm`) doesn't accidentally show an empty section.

2. **Scheduling per-session tally** (`341941e`). The top of
   `/admin/scheduling` was previously "Oral: X · Poster: Y" which
   didn't help balance the three parallel rooms within each time
   block. Replaced with a per-session grid grouped by time block
   (Undergraduate / Session I / Session II). Each block shows its
   oral rooms side by side with its poster bucket plus a block total.
   Green pills for oral, blue for poster. Totals line above:
   "`N total · M in a session`" with amber call-outs for
   "assigned a format but no session yet" and "no format yet" when
   non-zero. Legacy / free-text session values that don't match the
   canonical seven buckets surface in an amber footer so they aren't
   silently invisible.

3. **Bulk poster-number import** (`1cd3bd7`). Committee delivered
   `docs/poster_numbers.csv` with 195 poster assignments. New loader
   `scripts/load-poster-numbers.mjs` (same pattern as the faculty and
   MGL ambassador loaders) reads the CSV and emits
   `supabase/migrations/2026-12-27_load_poster_numbers.sql`. Match key
   is the 8-char abstract ID prefix (`submissions.id::text LIKE
   '<prefix>%'`). Wrapped in a PL/pgSQL DO block that:
   - **Aborts on prefix collision** (>1 match) so two posters can't
     silently scramble if the DB ever has UUIDs starting with the
     same 8 chars.
   - **Emits NOTICE** when a prefix matches 0 rows, keeps going, and
     reports totals at the end.
   - **Scopes to active event + non-withdrawn**.
   - **Idempotent** — re-runs just overwrite with the same values,
     so the Albalawi → Bond rows Aimee had entered by hand first
     were a no-op on re-run.

   194 of 195 rows landed. One skipped: **Lily Stevens, Session I
   #144** — Excel exported her all-numeric hex abstract ID as
   scientific notation (`"9.75E+08"`), which can't be recovered
   deterministically (could be any `97500000`–`97599999`). Aimee
   assigned it manually via `/admin/scheduling`. If this pattern
   repeats (another CSV with numeric-only IDs), the fix is: format
   the Abstract ID column as **Text** before pasting into Excel so
   it stops helpfully converting hex strings to floats.

4. **Dependabot sweep** (`f3385f5`). Three advisories were open going
   into this session (1 high + 2 moderate):
   - `sanitize-html` 2.18.1 → 2.19.0 (3 XSS fixes — same package
     backs the `/submit` rich-text sanitizer, real exposure).
   - `domutils` 4.0.2 → 4.1.2 (6 high-severity DoS / quadratic-time
     advisories).
   - `semver` root 6.3.1 → 6.3.2 and nested (sharp,
     is-bun-module, typescript-estree) → 7.8.6 (ReDoS).

   Dependabot PR #4 had been open for the sanitize-html bump but was
   stale (branch created before several unrelated commits that
   touched `package-lock.json`). User misread the Dependabot run log
   as a failure — it was actually `"Deferring creation of a new pull
   request. The existing pull request will update in a separate job"`,
   which is success behavior (don't open a duplicate).

   Rather than rebase PR #4 and leave two alerts open, ran
   `npm audit fix` locally — one lockfile-only commit covered all
   three advisories. **`package.json` is untouched**; only
   `package-lock.json` changed. `npm audit` reports 0, type check
   passes. PR #4 is now redundant — Aimee can close it with a
   `@dependabot close` comment or manually. This matches the pattern
   of the earlier lockfile-only audit fix (commit `0eae119`).

**Still open at session end:**
- Pre-existing `Date.now()` lint warnings at `src/app/(app)/submit/page.tsx:149`
  and `src/app/(app)/submit/submit-form.tsx:1434` (inside the
  `pastSubmissionClose` check). Still not introduced here. Fix is to
  wrap in `useMemo` or move to a server-side computed prop when
  either file is next touched.
- PR #4 (dependabot sanitize-html) is now redundant and should be
  closed.

---

### Previous resume — Dec 24, 2026 (judge assignment visibility + volunteer role tweaks)

Three small admin-facing sprints — all committed and pushed. Two commits
on main: `7ccb74e` (judge-needs per-category + scheduling time-preference
column) and `06848bd` (volunteer backup_count + reception row + swag
rename). One migration ran in Supabase during the session.

1. **Per-category judge signup counts on `/admin/volunteers`** (`7ccb74e`).
   The "Judges needed" card now shows, for each session (Oral, Session I,
   Session II, Undergrad), how many signed-up judges match that slot by
   eligibility + format + time-slot preference, alongside the demand
   number. Two new columns: "Signed up" (count of matching active judges)
   and "Gap" (amber when short, green when met). Rows reordered so Oral
   (smallest need = 8 faculty) is first, then Sessions I & II (biggest
   expected need), then Undergrad.
   - A separate **no-preference pool** row below the table tracks fully
     flexible judges — those who ticked ALL three time slots AND every
     format their eligibility allows. These are the floaters assigned
     last to backfill gaps. The pool is EXCLUDED from per-category
     "Signed up" counts so the per-session numbers reflect judges who
     specifically chose that slot.
   - Judges may appear in more than one row (e.g., faculty available for
     both Session I and Session II shows up in both). Footnote on the
     card calls this out so Aimee doesn't read overlap counts as double-
     counted total signups.
   - `judge-needs.ts` was restructured — `computeJudgeNeeds` now also
     takes `preferred_time_slots` + `preferred_formats` per judge and
     returns a `CategorySignups` object per slot plus a `noPreferencePool`
     breakdown by eligibility.
   - **Conflicts intentionally NOT auto-wired.** Conflicts are free-text
     ("Dr. X's student"), and the oral roster isn't fully locked, so
     cross-reference stays manual for now — the conflict column on the
     judges table remains the surface. If the oral roster locks before
     assignment, this is the follow-up: parse the free-text conflicts
     and flag overlap with the released oral presenter list.

2. **Time-preference column replaces Title on `/admin/scheduling`**
   (`7ccb74e`). Reads `submissions.session_preference` as a colored
   pill — green=Early, indigo=Late, gray=No preference, purple=Undergrad
   poster. Undergrads ALWAYS render as "Undergrad poster" regardless of
   what they picked, with a small "picked: X" line beneath when their
   stored preference differs — because that's a constraint, not a
   preference. Title stays searchable in the haystack (preference +
   classification now searchable too) and shows as a tooltip when
   hovering the presenter cell.

3. **Volunteer backup_count column + reception setup role + swag rename**
   (`06848bd` + migration `2026-12-24_volunteer_backup_count_swag_reception.sql`,
   already applied in Supabase by Aimee).
   - **Why a schema change was needed:** the old implicit cap was
     `min_count * 2` (equal primary + backup). The new reception setup
     role is 4 primary + 2 backup, which the N+N model can't express.
     New `backup_count INT NOT NULL` column with default 0; existing
     rows back-filled to `backup_count = min_count` so the 17 seeded
     roles keep their original cap. New rows must set backup_count
     explicitly (default 0 forces it). Cap computation is now
     `min_count + backup_count` in all four code paths (sign-up action,
     public volunteer page, admin volunteers page, event-signup UI line
     "N primary + M backup").
   - **Jan 23 · 3:45 – 4:30 pm reception setup** — "Rearrange tables
     and add chairs for the award reception." 4 primary + 2 backup,
     phase=saturday_afternoon, sort_order=230 (sits between the
     3:15 – 3:30 pm final poster takedown at 220 and the 5:30 – 6:00 pm
     pack-up at 300).
   - **"Sticker distribution" → "Swag distribution"** on both morning
     (sort_order 90) and afternoon (sort_order 130) rows. UPDATE
     matches on exact description so re-running the migration is a
     no-op. Sidebar blurb copy on `/volunteer/event` also changed from
     "morning sticker table" → "morning swag table", and the
     saturday_afternoon blurb now mentions reception setup.
   - Migration is idempotent (DO $$ guard on the CHECK constraint,
     `IF NOT EXISTS` on the column add, NOT EXISTS guard on the
     INSERT keyed to sort_order 230).

**Still to do:**
- Aimee is about to work on the next task — reconfirm scope when resuming.
- Pre-existing `Date.now()` lint warnings in `page.tsx:149` and
  `submit-form.tsx` (StatusHeader `pastSubmissionClose`) are still open
  from Dec 19 — not introduced here.

---

### Previous resume — Dec 19, 2026 (concurrency: hard-block stale saves + sessionStorage stash)

Session solved **Problem 3** from the Dec 18 resume marker — the
`/submit` last-save-wins race between admin + mentor (or two mentors)
editing the same abstract. Code is in the working tree, two-tab manual
test confirmed end-to-end working. **Not committed yet**.

**UX decisions locked at start of session:**
- **1B** — All three save paths (`saveDraft` / `submitDraft` /
  `finalizeSubmission`) enforce the check, not just finalize. The
  common collision is admin + mentor on drafts, so finalize-only would
  miss the real risk.
- **2C** — Blocking modal + sessionStorage stash. Modal has only a
  "Reload now" button (no backdrop-dismiss). Before reload the user's
  in-flight `FormState` is stashed so keystrokes aren't lost; a yellow
  banner on the reloaded page offers "Restore my changes" or
  "Discard".
- **3A** — No proactive "someone else is viewing" indicator.
  Reactive-only is right for the volume (~100 abstracts/year, review
  concentrated in a few weeks).

**Server mechanic (`src/app/(app)/submit/actions.ts`):**
The compare-and-swap lives on the UPDATE itself:
```
.from('submissions')
.update(patch)
.eq('id', submissionId)
.eq('updated_at', clientUpdatedAt)
.select('updated_at')
.maybeSingle()
```
Zero rows match → `.maybeSingle()` returns `null` → throw
`new Error('SUBMISSION_STALE: ...')`. The `SUBMISSION_STALE:` prefix
is a sentinel the client detects via `startsWith()`. **Cannot export
the sentinel as a const** from `actions.ts` — `'use server'` files
reject non-async exports and silently break the whole module (every
import of `createDraftSubmission` from `/abstracts/actions.ts` fails
with "The module has no exports at all"). The literal is inlined in
the throw instead. No DB migration needed — the existing
`trg_submissions_updated_at` trigger auto-advances `updated_at` on
every submission UPDATE, so the returned timestamp is the fresh
snapshot the client tracks for its next save.

All three wrapper actions now take a third `clientUpdatedAt: string`
arg and return `{ ok: true, updatedAt }`.

**Client mechanic (`src/app/(app)/submit/submit-form.tsx`):**
- New `initialUpdatedAt: string` prop, held in state as
  `serverUpdatedAt` and refreshed from every successful save response.
- Stash key: `cvmbs-submit-stash-${submissionId}` in sessionStorage.
  Written just before opening the blocking modal.
- `StaleConflictModal`: full-screen overlay, no backdrop-dismiss,
  single "Reload now" button calling `window.location.reload()`.
- `useEffect` on mount reads the stash; if present, a yellow banner
  renders above the save-status banner. "Restore my changes" sets form
  state to the stashed `FormState` (losing the server's new values
  for those fields, which is the explicit user choice); "Discard"
  wipes the stash and keeps fresh server state.
- The `setStashedState` call in the mount effect has an
  `eslint-disable-next-line react-hooks/set-state-in-effect` with
  justification — reading browser-only sessionStorage after hydration
  has no cleaner idiomatic alternative here.

**Files touched (not yet committed):**
- `src/app/(app)/submit/actions.ts` — new `clientUpdatedAt` param on
  `persistSubmission` and all three wrappers; eq-filter + maybeSingle
  on UPDATE; returns `{ ok, updatedAt }`. The empty-authors silent-
  skip path also returns the fresh `nextUpdatedAt` (submission row
  was already updated above).
- `src/app/(app)/submit/submit-form.tsx` — `initialUpdatedAt` prop,
  `serverUpdatedAt` / `staleModalOpen` / `stashedState` state,
  stash/restore handlers, `StaleConflictModal` component, yellow
  restore banner at top of the form.
- `src/app/(app)/submit/page.tsx` — passes `initialUpdatedAt`.
- `src/app/(app)/admin/abstracts/[id]/page.tsx` — passes
  `initialUpdatedAt`.

**Still to deploy:**
- Commit the four files above and push to Vercel.
- Dec 18 deploy items (check Supabase if not yet run):
  `2026-12-18_submission_authors_select_rls_fix.sql`,
  `2026-12-18_load_mentor_names_and_roles.sql`, push of commits
  `a4f5bd6` + `e78c8c1`.

**Open follow-ups:**
- Pre-existing `Date.now()` lint errors in `page.tsx:149` and
  `submit-form.tsx` (inside `StatusHeader`'s `pastSubmissionClose`
  check) surface as React 19 purity violations. Not introduced here,
  not fixed here. Wrap in `useMemo` or move to a server-side
  computed prop when touched next.

---

### Previous resume — Dec 18, 2026 (author-wipe root cause + impersonation + mentor data cleanup)

Session spanned six commits — start with `8322bdc`, end with `e78c8c1`.
First four pushed to `main` mid-session; last two (`a4f5bd6`,
`e78c8c1`) still unpushed at session end. Two migrations ready to run
in Supabase.

**The user-reported symptom:** mentors and presenters saw missing
*author* fields (presenter name/email, Mentor 1/2/3, coauthors) on
`/submit`, while everything on the `submissions` table proper (title,
abstract, funding, dept, classification, etc.) persisted normally.
When mentors re-typed their own name to "fix" the blank slot and saved,
the admin later saw whole author rows wiped.

The clean pattern — only `submission_authors` fields vanishing — was
the smoking gun.

**Root cause (commit `8322bdc`):** the policy shipped in
`2026-09-30_committee_role.sql` on `submission_authors` was `FOR ALL`,
so its `USING` clause gated SELECT too. The clause required
`admin OR submission.status IN ('draft','submitted')`. Non-admins
opening any finalized or withdrawn abstract got zero author rows back
from PostgREST — silently. The parent submission still rendered
because `submissions_access_read` doesn't gate on status. Compounded
by `persistSubmission`'s DELETE+INSERT wiping the real author rows
when a mentor "fixed" the empty form and saved: the Dec 14 safety net
only skipped the wipe when the incoming list was fully empty, not
when it was a subset of what's in the DB.

Six shipped pieces:

1. **RLS fix on `submission_authors`** (`8322bdc`). Migration
   `2026-12-18_submission_authors_select_rls_fix.sql` drops the
   `FOR ALL` policy and replaces it with:
   - `FOR SELECT` gated only by `current_user_can_access_submission`
     (matches `submissions_access_read` semantics — if you can read
     the submission, you can read its authors).
   - Separate `FOR INSERT/UPDATE/DELETE` policies that keep the
     status restriction so non-admins still can't write to
     finalized/withdrawn rows.
2. **Hardened wipe safety net in `persistSubmission`** (`8322bdc`).
   Second guard added below the existing empty-list skip: if the
   incoming list is non-empty but is missing the presenter row while
   the DB has one, abort with a clear error. Defense-in-depth —
   should rarely fire once the RLS fix is live, but catches stale
   forms and future deserialize/serialize regressions.
3. **Impersonation picker + sticky banner** (`835dab9`). Admin-only
   "View as" dropdown in the top-right of the app layout. Cookie
   `cvmbs_impersonate_uid` (HttpOnly, 8h) swaps the user returned by
   `getCurrentUser()` so UI gates (isAdmin / hasAdminAccess / locked
   form fields / "my role" badges) respect the impersonated identity.
   **Writes still execute as the real admin's RLS identity** — the
   amber banner warns about this. Non-admin cookie forgery has no
   effect: the admin check runs on every `getCurrentUser()` call.
   Files: `src/lib/impersonation.ts`, `src/lib/auth.ts` (rewritten to
   honor cookie), `src/app/api/dev-tools/impersonate/route.ts`,
   `src/app/api/dev-tools/users/route.ts`,
   `src/components/impersonation-banner.tsx`,
   `src/components/role-switcher.tsx`, wired into
   `src/app/(app)/layout.tsx`.
4. **Picker enriched with relational tags** (`e9f0a17`). "Mentor"
   isn't a stored role in `user_roles` — mentor-ness is relational
   via `submission_authors.is_mentor`. The picker was only showing
   stored roles, so actual mentors looked identical to random
   accounts and typing "mentor" matched nothing. `/api/dev-tools/users`
   now derives `presenter` / `mentor` / `submitter` tags from
   `submission_authors` + `submissions` and merges them with stored
   `user_roles`. Faculty-linked mentors (common case) resolve through
   `faculty.profile_id` → their profile gets the `mentor` tag even
   though the author row carries only `faculty_id`.
5. **Mentor name backfill + `mentor` role grant** (`a4f5bd6`). Aimee
   curated `docs/ResearchDay_mentors.xlsx` with 115 mentor names +
   emails + UIDs (where known). New loader `scripts/load-mentor-
   profiles.mjs` reads the xlsx (uses a small inline xlsx-as-zip
   parser — no npm deps) and emits
   `2026-12-18_load_mentor_names_and_roles.sql`:
   - UPDATE profiles SET first_name/last_name/full_name/email for 92
     signed-up mentors keyed by id.
   - INSERT user_roles (uid, 'mentor') ON CONFLICT DO NOTHING.
   Idempotent — safe to re-run. 23 mentors haven't signed up yet; the
   script summarizes them. Re-run `node scripts/load-mentor-profiles
   .mjs` after each one signs up and the xlsx is updated.
6. **Impersonation scopes the admin view to target's access**
   (`e78c8c1`). Previously, impersonating a mentor still showed every
   abstract on `/abstracts` because RLS runs as the real admin → sees
   all. New helper `effectiveUserHasAccess()` in
   `src/lib/impersonation.ts` mirrors the four non-admin RLS paths
   (submitter / profile_id author / email author / faculty-linked
   mentor). `/abstracts` filters the admin's all-access result
   through this helper when impersonating. `/submit?id=X` for an
   abstract the target can't access shows an amber "this user can't
   see this abstract" screen. `/admin/abstracts/[id]` intentionally
   bypasses — admin can always reach any abstract from the console.

**Still to deploy:**
- Run `2026-12-18_submission_authors_select_rls_fix.sql` in Supabase
  (CRITICAL — the "missing data" bug persists on prod until this runs).
- Run `2026-12-18_load_mentor_names_and_roles.sql` in Supabase.
- `git push` to send `a4f5bd6` + `e78c8c1` to Vercel.

**Open follow-ups:**
- 23 mentors still need to sign up. Once any of them does and Aimee
  adds their UID to `ResearchDay_mentors.xlsx`, `node scripts/load-
  mentor-profiles.mjs` regenerates the migration with the new row.
- `/admin/abstracts/[id]` intentionally bypasses impersonation
  scoping. If Aimee ever wants the admin console to also simulate the
  target user's view, flip that.

**Problem 3 (concurrency) was solved in the Dec 19 session above.**

---

### Previous resume — Dec 15, 2026 (abstract portal polish + scheduling tool)

Pushed to `main`, all Vercel-deployed. Session spanned three commits —
start with `471f1f3`, end with `b1caac7`. Three shipped pieces:

1. **Resizable columns on /abstracts** (commit `471f1f3`). Each header
   now has a 6px drag handle on its right edge. Pointer-drag resizes
   the column; widths persist to `localStorage` per browser under
   `cvmbs-abstracts-column-widths`. "Reset column widths" link above
   the table restores defaults. Table layout is `fixed` with explicit
   per-column pixel widths in a `<colgroup>`; total table width = sum
   of column widths (so on a big monitor the table sits left-aligned
   rather than stretching). Mobile unchanged — same touch-scroll in
   the `overflow-x-auto` container. Server-side data fetching stays in
   `page.tsx`; the new `abstracts-table.tsx` is a client component that
   receives pre-shaped rows. Aimee liked the reset button
   specifically — worth keeping that affordance on future draggable UI.
2. **Default sort by presenter last name on /abstracts** (commit
   `04327a6`). Replaces `created_at desc`. Sort key is
   `presenterLast?.toLowerCase()`; falls back to parsing the last
   whitespace token of `presenterDisplay` or `presenterFirst` when
   there's no profile-linked last name. Rows with no presenter name
   set sort to the bottom. First name is the tiebreaker. Sort happens
   in JS after mapping because Supabase can't order on nested
   relation columns from the client query API.
3. **Presentation scheduling tool** (commit `b1caac7`). New
   `/admin/scheduling` route lets admin assign each submitted/finalized
   abstract a session + presentation number. Time is derived from the
   session string (not stored) via `timeForSession()` in
   `src/lib/presentation-schedule.ts` — every talk in Session I shares
   11:00 am – 1:00 pm regardless of room. Session dropdown options
   depend on the abstract's oral/poster assignment: posters get
   Undergraduate / Session I / Session II; orals get Session I–Boardroom,
   Session I–Auditorium, Session II–Boardroom, Session II–Auditorium.
   Pre-oral-release the dropdown is disabled and rows show "Not
   assigned". Independent release gate (`events.schedule_released_at`,
   parallel to `assignments_released_at`) controls whether presenters
   see the session/time/number vs. "To be announced" on `/submit`
   Presentation details. Half-filled rows stay as "To be announced"
   per field even after release so admin can publish progressively.
   Committee-review CSV picks up 4 new columns: Assigned format,
   Assigned session, Assigned time (derived), Presentation #. Admin-
   only — committee members don't get write access to the schedule
   (the oral review happens with committee; the schedule itself is
   admin). Saves on blur inline per row with Loader/Check indicators.
   Migration `2026-12-15_presentation_schedule.sql` was applied in
   Supabase during this session.

Next on resume: scheduling needs ~half the abstracts' presentation
numbers filled in. Two release approaches available: (1) release now
and fill in live (each save auto-reveals to that presenter via
`revalidatePath('/submit')`), or (2) wait until full rows are populated
then release once. Aimee leaning toward option 2 but either works.

Also still in the deferred pile from Dec 14 PM:
`tasks/mentor-access-handoff-2026-12-14.md` items (picker-mode email
stamping, pre-event audit, admin mentor dashboard, external-mentor
`allow_review_access` flag).

---

### Previous resume — Dec 14, 2026 PM (full session summary)

Pushed to `main`, all Vercel-deployed. Session spanned four commits —
start with `3fcb240`, end with the portal cleanup. Six shipped pieces:

1. **Release oral/poster assignments to presenters.** Commit `3fcb240`.
   Committee ticks boxes on `/admin/oral-review`; admin flips a single
   flag to broadcast the decisions to the portal.
   - Migration `2026-12-14_assignments_released.sql` adds
     `events.assignments_released_at` (nullable; NULL = not released) +
     a second RLS SELECT policy on `oral_review_selections` so
     presenters (and mentors/submitters, via
     `current_user_can_access_submission`) read their own submission's
     row only after release. Admin/committee policies from 2026-12-01
     still apply (unioned).
   - `/admin/oral-review` gets a release-status card above the
     candidates table (`release-toggle.tsx`). Admin-only button —
     committee members see state but can't flip.
     `setAssignmentsReleased()` in `actions.ts` writes
     `assignments_released_at` on the active event.
   - `/abstracts` shows a Format column (green Oral pill, blue Poster
     pill) that appears only after release.
   - Assignment is **derived**, not denormalized: presence of a row in
     `oral_review_selections` = Oral, absence = Poster. Committee
     tweaks post-release are visible live (not frozen) — intentional.

2. **Author-wipe bug** (commit `3fcb240` overcorrected, `fffee52`
   fixed properly). Mentors reviewing abstracts were saving back empty
   author state and wiping the presenter + mentor rows wholesale. Root
   cause: the picker name inputs cleared `profile_id` / `faculty_id`
   on every keystroke, so a single accidental backspace produced a row
   with empty name + null id that `serializeAuthors` filtered out —
   and the wholesale delete+reinsert ran with an empty list. Losing
   the mentor's own author row also cost them RLS access and their
   abstracts vanished from `/abstracts`. The initial fix locked the
   entire author section for mentors (`3fcb240`) but Aimee wanted
   mentors + presenters editing authors through the 1/4 deadline, so
   `fffee52` unlocked everything with surgical root-cause fixes:
   - Picker inputs **no longer clear the identity on keystroke** —
     typing keeps `faculty_id`/`profile_id` intact. Unlink still
     works by emptying the field, picking a different suggestion, or
     toggling to "Not listed".
   - Server safety net in `persistSubmission`: if the incoming author
     list serializes to empty but the DB still has rows, skip the
     wipe entirely (silent no-op on authors; other fields still save).
   - Aimee manually backfilled every damaged abstract from a prior
     download before the fix shipped.

3. **Classification locked for mentors** (`fffee52`). The one
   presenter-identity field we chose to lock for non-submitter non-
   admin viewers. Department / Program / Affiliations / Byline all
   stay editable — many presenters still have those blank and mentors
   are actively helping fill them in. Presenter name + email + mentor
   slots + coauthors are back to editable.

4. **"Presentation details" section** (commit `246f6aa`). New read-
   only section below Preferences on `/submit`. Shows the committee's
   final oral/poster assignment (once released) plus three placeholder
   rows — Session, Date & time, Presentation # — that will be
   populated later from an admin-only scheduling tool **we have not
   built yet**. Visible to presenters, mentors, and admin as view-only
   for now. Replaces the big green "Your format assignment" banner
   that used to live inside Preferences. Also locks preferred-format
   radios for mentors always (not just post-release); the submitter
   still owns the preference until release.

5. **Green Labs cert section verified working for mentors**
   (no code change). `author-certs-section.tsx` + `computeAuthorRows`
   in `submit-form.tsx` already iterate over mentors — picker-mode
   mentors get their email from the faculty roster, not-listed
   mentors use the typed email. Aimee confirmed in-browser that the
   section renders on her view with mentor rows and upload buttons.
   False alarm; no change shipped.

6. **Close new submissions + horizontal scroll** (commit pending at
   session close, see bottom of file). New-submissions UI button is
   grayed out with "Submissions closed" caption and the server action
   refuses too. **To re-open next cycle:** flip
   `NEW_SUBMISSIONS_ENABLED` in `src/lib/submissions-config.ts` from
   `false` to `true`. Also added horizontal scroll (`overflow-x-auto`
   + `min-w-[820px]`) to the `/abstracts` portal table since the
   Format column added in #1 pushed it past the viewport width on
   mid-sized screens.

Migration `2026-12-14_assignments_released.sql` already applied in
Supabase (Aimee ran it before testing uncovered the author-wipe bug).

Next on resume: deferred items from `tasks/mentor-access-handoff-
2026-12-14.md` still open (picker-mode email stamping, pre-event
audit, admin mentor dashboard, external-mentor `allow_review_access`
flag). Plus the admin scheduling tool to populate Session / Date &
time / Presentation # for the Presentation details section.

---

### Earlier on Dec 14, 2026 (morning) — mentor access overhaul + byline UX

Shipped in commits `d6fa898` (byline UX) and `f2ce94c` (mentor access
RLS), plus `0431fe8` (data cleanup + email corrections + handoff doc).

1. **Byline UX rework + Mentor 3 slot** (commit `d6fa898`). Authors section
   on `/submit` split into Mentors / Coauthors / Byline. The byline is now
   a submitter-editable textarea persisted to `submissions.byline` — a live
   suggestion is still computed from Presenter + Coauthors + Mentors, but
   once the submitter edits, their version sticks. "Other Mentor" replaced
   with "Mentor 3" (same picker/not-listed shape as Mentors 1 & 2). Mentor
   validation tightened: picker-mode mentors must actually click a roster
   suggestion; not-listed mentors must supply an email. Migration
   `2026-12-07_submissions_byline.sql` ran previously in Supabase.
2. **Mentor access RLS fix** (commit `f2ce94c`). `handle_new_user` trigger
   now auto-populates `faculty.profile_id` when a new signup's email
   matches an unclaimed faculty row. Free-text mentor rows backfilled to
   the faculty roster by name match. See the handoff doc at
   `tasks/mentor-access-handoff-2026-12-14.md` for the full story +
   next-year design recommendations.
3. **Data cleanup + email corrections** (commit `0431fe8`). Migrations
   `2026-12-14_mentor_access_data_cleanup.sql` (6 missing CVMBS faculty +
   email backfill on 8 null-email mentor rows) and
   `2026-12-14_mentor_email_corrections.sql` (fixed 5 faculty emails:
   Rick→Richard, Kelly Hall→KHall.Wilke, Marlis Rezende→
   Marlis.De_Rezende, Jason Bleedorn→J.Bleedorn, Sean Boland→
   @rams.colostate.edu). Plus `.gitignore` adds `dev-server.log`.

Mentor review-request email went out to ~100 mentors on 2026-12-14. The 7
"External to CSU, not adding review access" rows were excluded from the
mailing manually; the RLS doesn't yet enforce this — see item 5 in the
handoff doc for the planned `allow_review_access` flag.

---

### Previous resume — Dec 1, 2026 (volunteer tooling shipped)

Volunteer tab now has two options: Judge (existing /judge form) and
Event helpers (new /volunteer/event). Admin side lives at
/admin/volunteers with two tabs.

Shape:
- Sidebar entry renamed "Volunteer to Judge" → "Volunteer", pointing at
  the new /volunteer landing page. /judge still exists at the same URL
  so deep links (leaderboard, old emails) keep working; nav match
  treats /judge as part of /volunteer so the sidebar entry stays
  highlighted.
- /volunteer/event is sign-up-genius style: roles listed by phase
  (setup / event / cleanup), each role shows min_count primary + min_count
  backup slots (so 2× min_count total). Sign-up order determines
  primary vs. backup label. Collects phone number — stored in
  volunteer_signups but only ever rendered on /admin/volunteers.
- Judge sign-ups now have a status (pending/approved/backup/declined,
  default pending). A banner on /judge shows the status on return
  visits so people stop panic re-signing. /admin/volunteers has a
  per-row status dropdown.

Three new migrations must be run in order:
1. 2026-12-01_volunteer_roles.sql (seeds 17 rows for the active event)
2. 2026-12-01_volunteer_signups.sql
3. 2026-12-01_judge_status.sql

If the 17 role rows need editing after seed, do it directly in Supabase
— no admin CRUD UI for volunteer_roles yet (YAGNI; one-off per year).

Next on resume: Aimee runs the three migrations in Supabase, test-signs
up in-browser, and gives the UI a once-over. Judge-assignment tooling
(who judges what) is still deferred per the original plan.

---

### Previous resume — Dec 1, 2026 (oral-review tool shipped)

Interactive committee tool for picking the 32 oral presenters now
lives at `/admin/oral-review` (admin + committee_member). Replaces
the earlier "Committee review" CSV workflow at `/admin/abstracts`
— the CSV still exists as a fallback, but the active page is now
the intended entry point.

Shape:
- **Auto-filter runs server-side.** Removed before the committee ever
  sees the list: `preferred_presentation_type` in ('Poster only',
  'No preference'), `classification` in ('Undergraduate Student',
  'Research Staff'), and prior oral presenters
  (`previously_presented AND previous_format='Oral'`). Only
  submitted + finalized abstracts are candidates.
- **Checkbox-driven selection** persists to `oral_review_selections`
  table — shared state so the two faculty committee members see
  each other's picks and can resume.
- **Sticky live summary panel** at top: total /32 (red if >32),
  science-category mix (basic/clinical/translational target
  ~50/25/25), Early/Advanced stage mix, Early-preference count /16
  (red if >16), Late-preference count /16 (red if >16). Last two
  are the "time preference flag" — if either session's preference
  count exceeds its 16-slot capacity, the summary explains how
  many presenters will have to flip sessions.
- **Trimmed columns vs. CSV.** No abstract ID, status, dates, emails,
  affiliations, abstract body, funding, coauthors, byline, submitter.
  Only what the committee reads to make the call: presenter + class
  + dept/program + science type + stage + session pref + prior-RD
  badge + title + mentor(s).
- Migration `2026-12-01_oral_review_selections.sql` must be run in
  Supabase before this works in prod. Not yet pushed.

Next on resume: Aimee runs the migration in Supabase, walks through
the page in-browser with real data, then decides whether to iterate
(e.g. per-row Early/Late assignment with override flag, if the
pref-count-only view isn't granular enough).

---

### Previous resume — Oct 13, 2026 (end of leaderboard sprint day 2)

Read `tasks/leaderboard-handoff-2026-10-13.md` FIRST. It covers what
shipped in the Oct 13 session: secret achievements, Supabase key
rotation to the new publishable/secret system, Next 16.3→16.4 bump
(closed 6 Dependabot CVEs), Platinum Mentoring Top 10, and Department
Turnout. All pushed to prod; working tree clean.

Short version:
- **Branch `main` is up to date with `origin/main`**, nothing pending.
- `/leaderboard` now has: player card w/ secret-achievement reveal,
  thermometer, Guild Showdown, Green Pipette, 🏛️ Dept Turnout,
  💎 Platinum Mentoring Top 10, "How to earn points."
- All phase-driven cards (thermometer, guild, platinum, dept turnout)
  share a three-stage counting lifecycle — drafts mode now → finals
  mode after Jan 4 → no-shows removed post-event (stage 3 still TODO).
- Legacy Supabase anon JWT + service_role JWT fully decommissioned;
  all code reads `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` +
  `researchday_secret_key`.
- Next bumped to 16.4.0; 6 of 8 Dependabot alerts fixed. The 2 remaining
  (`sharp` + `source-map-js`) have no upstream patch yet.
- Next Nov 18 feature in the queue: **Clipboard Cup** (judge sign-ups
  per dept). Then Affiliation Showdown; Training Grant Throwdown
  blocked on a trainee-roster CSV from Aimee.

Everything below ("⏸ Paused 2026-09-30" and the Oct 12 marker that
was previously here) is pre-Oct-13 context, mostly superseded by the
handoff doc.

### ⏸ Paused 2026-09-30 — resuming after CRC sprint

The platform is feature-complete for the Sep–Oct sprint. Aimee is pausing
to work on the **CRC scoring system** (different repo, needs to demo for
research/accounting staff on 2026-10-01). Everything below is shipped
and deployed; nothing is half-done.

**When we resume, the only outstanding scope is stage 8 of the Green
Labs epic** — points calc + live leaderboard. That work is **blocked on
the committee's approved feature spec**, which Aimee has out for review.
Do NOT invent points logic on resume; wait for the committee's doc, then
break it into tasks. The `/leaderboard` route today is an intentional
"Coming soon" stub (commit `1630c6b`) — not a work-in-progress page.

**Two known prerequisites** that we'll need to solve alongside the
leaderboard spec:

1. **Name-only ambassador matching.** The 151 MGL CSV rows have no
   email — matching them to coauthors on abstracts (also often no
   email) requires human review. `/admin/names` already handles the
   "same person, different spellings" pattern for abstract-side names;
   we'll likely want a cross-reference tool that pairs CSV ambassadors
   to abstract-side coauthor names before points math runs.
2. **Lab certifications not loaded.** About doc says 100 pts flat per
   certified lab (My Green Lab or Green Paw). No CSV, no upload UI for
   labs yet. Own mini-epic when it comes.

**Not blocking, worth flagging while it's fresh:**

- `profiles.is_green_labs_ambassador`, `faculty.my_green_labs_certified`,
  `faculty.green_paw_certified` booleans still exist but are effectively
  deprecated — the `certifications` table is the new source of truth.
  No live callers write to the booleans. Consider dropping or reconciling
  in a future pass.
- One Aimee-known test gap: the About page + `/leaderboard` stub +
  committee_member role were pushed at the end of the Sep 30 session
  but not confirmed in-browser. Also **the committee_member migration
  must be run in Supabase** — `2026-09-30_committee_role.sql`. Visit
  `/about`, `/leaderboard`, then `/settings` (the role picker should
  now include "Committee member") on first resume.

### Completed (Sep 23, 2026 rebuild for Monday go-live)
- [x] Project initialized with Next.js 16 + TypeScript + Tailwind
- [x] shadcn/ui components installed
- [x] Supabase project created (CVMBS-Research-Day)
- [x] **Schema rewritten** for multi-role + Green Labs (v2 in `supabase/schema.sql`)
      — departments, faculty, profiles, user_roles (M2M), events, submissions,
        submission_authors. 4 CVMBS departments and 2027 event pre-seeded.
- [x] Auth ported from CRC (login page, OTP + password, auth callback, signout)
- [x] Root layout with CSU-branded top nav (Schedule, About, Submit)
- [x] Public /schedule page (draft 2027 timeline)
- [x] Public /about page (placeholder for 2027 copy)
- [x] /submit page with draft → submitted → finalized workflow
      and faculty autocomplete in the author list
- [x] Landing page with deadlines + my-submission card

### Setup done (Sep 23, 2026)
- [x] Ran `supabase/schema.sql` in Supabase SQL editor.
- [x] Set event dates (Nov 16, 2026 close · Jan 4, 2027 finalize; both 11:59pm MST).
- [x] Configured Resend SMTP + email-code template (login working end-to-end).

### Completed (Sep 24, 2026 — sidebar + multi-audience site)
- [x] **Sidebar refactor.** Top nav replaced with a CRC-style persistent sidebar.
      All pages moved into `src/app/(app)/` route group; `/login` and `/signup`
      stay full-screen. Nav config lives in `src/lib/nav.ts`
      (public + auth + admin + utility sections). Dead `site-header.tsx` deleted.
- [x] **Signup flow.** New `/signup` page: captures first + last name, radio for
      "Presenter/trainee/non-faculty judge" (any email) vs "CVMBS Faculty"
      (must be `first.last@colostate.edu` — validated with `src/lib/email.ts`).
      OTP metadata written to `profiles.first_name` / `last_name` / `full_name`
      via `handle_new_user` trigger. Login page normalizes emails to lowercase
      and links to `/signup`. Migration `2026-09-24_first_last_name.sql` applied.
- [x] **Schema tweaks (migration `2026-09-24_schema_tweaks.sql` applied).**
      Dropped `UNIQUE (event_id, submitter_id)` on submissions so proxies can
      hold multiple drafts. Added `submission_authors.email` (identity for the
      one-per-presenter rule + auto-linking after signup). New RLS helper
      `current_user_can_access_submission()` gives read/write to submitter,
      presenter (profile_id or email match), mentor (profile_id or via
      `faculty.profile_id`), and admin. Added `judge_registrations` and
      `role_requests` tables with RLS.
- [x] **Abstract Portal.** `/abstracts` is now the list view: presenter first
      + last, title, status, "my role" (Submitter / Mentor / Presenter),
      Edit/View link. "New submission" button calls a server action that
      creates a draft and redirects to `/submit?id=…`. Prominent
      one-presenter-per-abstract instructions.
- [x] **Submit form.** `/submit` now takes `?id=…` (no id → redirect to portal).
      Ownership check replaced with RLS. Presenter row exposes a required
      email field. Server enforces "presenter already submitted for this event"
      at `submitDraft`/`finalize` time with a clear error message. Mentor
      editors get a blue "you're editing as mentor/presenter" banner.
- [x] **Judge sign-up.** `/judge` form with eligibility radio (faculty /
      advanced trainee / early trainee / undergrad). Format checkboxes are
      gated by eligibility: faculty=all, advanced=posters, early=undergrad
      poster only, undergrad=blocked. Time slots + conflicts + view / edit /
      cancel / reactivate flow. Time slot labels are placeholders — replace
      once `src/lib/schedule.ts` has the 2027 schedule.

### Completed (Sep 25, 2026 — content polish + form iteration + email fix)
- [x] **Home page.** Added Translational Medicine Institute venue line and
      static "Saturday, January 23, 2027" fallback if `events.event_date`
      isn't set.
- [x] **About page.** Merged the 9 committee names inline (Popichak,
      Bobadilla, Lee, Tang, Janke, Lombard, Oke, Selwyn, Stevenson),
      removed the "copy being finalized" banner, deleted the standalone
      `/committee` route + sidebar link.
- [x] **Schedule.** Dr. Adam Harris named as keynote; awards ceremony
      extended to 5:00 – 6:00 pm.
- [x] **Submit form iteration.**
  - Research stage now has the definition hint from the PRD 9/15 update:
    Early = undergrad / post-bacc / grad or resident with ≤2 yrs in
    program; Advanced = completed prelims and/or >2 yrs research
    experience.
  - New optional **Program** free-text field for presenters not in a
    CVMBS department (undergrads, cross-college programs). Department is
    now optional; server-side validation requires *at least one* of
    department or program.
  - Session preference options rewritten with schedule times:
    Undergraduate poster (10:15–11:15) · Early (11:30–1:30) ·
    Late (1:45–3:45) · No preference.
  - Author role checkboxes replaced with 3-option radio
    (**Author / Presenter / Mentor**); name field now labelled
    "Full name (as it should appear in the program)" with middle-initial
    hint.
  - Top yellow banner adds oral caution: "only 32 oral slots · people
    who haven't previously presented orally are prioritized."
- [x] **Judge form rewrite.** Replaced eligibility radio with a **Role**
      dropdown (14 options incl. dual-degree DVM trainees). Eligibility is
      auto-derived: Faculty → faculty; Research Staff / Postdoc →
      advanced; DVM / MS / Post-bacc / DVM-MS / DVM-MPH / DVM-MBA → early;
      Resident / Resident-PhD / PhD student / DVM-PhD show a manual
      Early-vs-Advanced picker; Undergraduate is blocked. Time slots now
      use the real schedule slots (10:15–11:15, 11:30–1:30, 1:45–3:45).
      Role id round-trips through the existing `detailed_role` column.
- [x] **Email troubleshooting (documented).** New signups fell back to
      Supabase's default "Confirm signup" template (which uses the link).
      Fix: edit that template body in Supabase Dashboard → Auth → Templates
      to mirror the Magic Link one using `{{ .Token }}`. Both must be
      customized for OTP-code UX end-to-end.

### Next session — resume here
- [x] **Abstract Guidelines received + live (Sep 28, 2026).** PDF
      uploaded to Supabase Storage `public-docs` bucket; the landing
      page callout is live in production.
- [ ] **Waiting on user for:** the finalized About page copy (still
      pending from Aimee's side as of Sep 25).
- [ ] **Reconcile the PRD.** The markdown PRDs in `tasks/` are stale;
      only the `.docx` version has the 9/15 updates. And the Sep 23–25
      build has diverged from the original vision in several ways (the
      submit form landed cleaner than the PRD sketch). PRD needs a
      pass before it can be trusted again.
- [ ] **Finish browser testing** of the Sep 24 + Sep 25 changes. Only
      Aimee's own profile exists so far, so multi-user scenarios (mentor
      access via faculty.profile_id, presenter opens someone else's
      submission, auto-linking on signup, cross-submitter presenter
      uniqueness) are all deferred until testers are recruited. Test
      plan lives in the Sep 25 chat transcript.
- [x] Updated Supabase **Confirm signup** template (Sep 28, 2026) so
      new signups get the OTP code instead of the default link.
- [x] **Task 6 — Settings.** Sep 28, 2026 — `/settings` now has a
      client-side password set/change form (uses `auth.updateUser`), a
      role-request form gated on `role_requests` RLS (mentor/judge/
      admin/volunteer, dedupes against current + pending), and a list
      of your prior requests with status pills. No self-cancel yet
      because RLS restricts delete to admins — punt to a schema tweak
      later if we need it.
- [x] **Task 7 — Public content.** Populated `/winners-2026` from
      vetmedbiosci.colostate.edu/research/research-day (Sep 28, 2026).
      `/about` and `/committee` (merged) are done.
- [x] **Task 8 — Faculty CSV loader.** Sep 28, 2026 — built
      `scripts/load-faculty.mjs` (reads `CVMBS-Faculty.csv`, applies
      case-preserving name normalization, lowercases emails) and emitted
      `supabase/migrations/2026-09-28_load_faculty.sql` (252 rows,
      upsert on email). Migration applied via Supabase SQL editor.
      Re-run the script anytime the CSV changes; the SQL is idempotent
      (only refreshes name/dept/is_active, preserves Green Labs flags
      and profile_id links).
- [x] **Submit form reorg (Sep 28, 2026 continued).** Sections reordered
      into a more editorial flow: Presenter (name + email + classification +
      dept-or-program + affiliations) → Mentors (**Faculty Mentor 1**
      required with faculty picker / "not listed" toggle, **Faculty Mentor 2**
      optional same pattern, one **Other Mentor** slot with name + optional
      affiliation) → Research type/stage → Title → Authors (comma-separated
      byline preview + coauthors list) → Abstract → Funding → Preferences.
      Byline order is: presenter → coauthors → Other Mentor → Faculty
      Mentor 2 → Faculty Mentor 1 (last position). Other Mentor affiliation
      is encoded into `submission_authors.display_name` with a ` · ` (middle
      dot) separator — no schema change; byline preview only shows the name
      portion. Instructions warn "Do not include degrees or affiliations in
      the name field." State split into `presenter` / `mentor_*` slots /
      `coauthors[]` and serialized back to the existing `submission_authors`
      shape on save. Submit is blocked until Faculty Mentor 1 is filled and
      every mentor named appears in the byline. Files: `submit-form.tsx`
      (rewritten), new `submit-authors.tsx` (`FacultyPicker` +
      `CvmbsMentorSlot` + `ExternalMentorSlot` + `CoauthorList` +
      `AffiliationsPicker`), old `author-list.tsx` deleted.
- [x] **Affiliations picker (Sep 28, 2026).** Presenter "Affiliations"
      field is now a grouped checkbox picker (Center · Institute ·
      Laboratory · Program · Training Grant) built from `docs/Affiliations.csv`
      (32 items). CSV is gitignored; run `node scripts/load-affiliations.mjs`
      to regenerate `src/lib/affiliations.generated.ts` when the CSV
      changes. Legacy free-text values from earlier drafts still round-trip
      as amber chips so nothing gets silently dropped.
- [x] **Local docs folder + guidelines link (Sep 28, 2026).** Moved the
      three source-of-truth files (Abstract Submission Guidelines PDF,
      Affiliations.csv, CVMBS-Faculty.csv) into `/docs/` — folder is
      gitignored. Both loader scripts (`load-faculty.mjs`,
      `load-affiliations.mjs`) now read from `docs/`. Landing page shows
      a "Submission guidelines (PDF)" link + callout section when
      `NEXT_PUBLIC_SUBMISSION_GUIDELINES_URL` env var is set — publicly
      visible, no sign-in required. To wire it up: upload the PDF to a
      public Supabase Storage bucket, copy the public URL, and set
      the env var in Vercel → Project → Settings → Environment Variables
      (and locally in `.env.local`). Section stays hidden until the env
      var is present.
- [ ] Author enhancements (deferred):
  - [ ] Capture Green Labs Ambassador status *per author* on the submit form.
  - [x] ~~Admin name-canonicalization for student misspellings.~~
        Sep 29, 2026 — `/admin/names` lists every unlinked hand-typed
        author name with count, role breakdown, and any dept/affiliation
        tags. Inline rename applies to every row with the exact-match
        current spelling. Server action is admin-gated and only touches
        rows where profile_id + faculty_id are both NULL.
- [x] ~~Convert affiliations from free text to multi-select~~ — done
      via the grouped checkbox picker above (source is a CSV rather than
      an admin-managed list, but functionally equivalent for now).
- [x] ~~"Abstract Instructions" doc / on-page guidance for submitters~~
      — replaced by the Guidelines PDF link on the landing page.
- [x] **PRD reconciled (Sep 28, 2026).** `tasks/prd-cvmbs-research-day.md`
      rewritten with a status legend (✅/🟡/⬜/🔵/⚫), 9/15/26 decisions
      folded in, and an Admin Backlog section that lists shipping-order
      priorities. `tasks/prd-phase0-foundation.md` collapsed to a
      "Phase 0 complete" marker pointing at the main PRD. `.docx` files
      preserved as historical originals.
- [x] **Admin console shell + first two pages (Sep 28, 2026).** New
      `/admin/*` routes: gated in `admin/layout.tsx` (isAdmin check,
      non-admins redirected to `/`). Index (`/admin`) shows two cards
      with live pending-count badges. **Requests page**
      (`/admin/requests`) — grant/deny pending role requests + approve/
      reject withdrawal requests, plus a "recently resolved" tail for
      audit. Grant is idempotent on the user_roles PK. **Abstracts
      overview** (`/admin/abstracts`) — aggregate count cards by status,
      amber banner if any withdrawals pending, filterable table
      (status/dept/session/free-text search), click-in detail at
      `/admin/abstracts/[id]`. Click-in view reuses `SubmitForm` with a
      new `adminView` prop; admins can edit any field regardless of
      status (finalized/withdrawn lock bypassed for admin role in
      `persistSubmission`). **Mentor picker default** flipped: new
      drafts start Faculty Mentor 1/2 in CVMBS picker mode so people
      don't rush past the autocomplete and type a name that's actually
      in the roster; existing "not listed" saves still round-trip
      correctly.
- [x] **Admin role bootstrapped on prod (Sep 28, 2026).** Verified via
      Supabase SQL — the `user_roles` row for aimeeoke is in place.
- [x] **Login/signup wording + name capture at login (Sep 29, 2026).**
      Login yellow banner rewritten to warn "This is not a university
      site" and stop users from trying their CSU SSO password. Green
      Labs mentions removed from login + signup wording. Login form now
      also captures First/Last name (optional; only used when the OTP
      flow creates a new profile — the `handle_new_user` trigger picks
      them up via the same user-metadata path as the /signup form).
- [x] **Rich text for abstract title + body (Sep 29, 2026).** Both
      fields now use TipTap so scientific notation from Word survives
      the paste. See "Rich text pattern" below for the reusable design.
- [x] **Per-author affiliation (Sep 29, 2026).** Coauthors, "Other
      Mentor", and CVMBS Mentor "Not listed" slots each get a chip
      picker: 4 CVMBS dept chips + "Other CSU Department or Program"
      + "Non-CSU". Stored as `submission_authors.department_id` (linked
      to `departments`) and `submission_authors.affiliation` (free
      text). Removed the FacultyPicker "unlink" affordance so submitters
      can't accidentally break a pre-loaded faculty link.
- [x] **Admin name-canonicalization (Sep 29, 2026).** `/admin/names`
      lists every unlinked hand-typed author name across submissions
      with counts, role breakdown, and dept/affiliation tags. Inline
      rename applies the change to every row with the exact-match
      current spelling. Server action is admin-gated; only touches
      unlinked rows.
- [x] **Certifications storage bucket (Sep 29, 2026).** Public-read
      Supabase bucket named `certifications` with 10 MB / PDF+PNG+JPEG
      limits. RLS: public read, auth insert, uploader/admin
      update+delete. Path convention (enforced in app, not RLS):
      `ambassadors/{profile_id}/{ts}-{name}` for personal Ambassador
      certs, `labs/{faculty_id}/{ts}-{name}` for lab / clinic certs.
      Helper library at `src/lib/storage.ts` — `uploadCertification`,
      `getCertificationPublicUrl`, `deleteCertification`,
      `buildCertificationPath`. See "Storage pattern" below.
- [x] **Certifications DB table (Sep 29, 2026).** New `certifications`
      table backs the Storage bucket with typed metadata. Three kinds
      (ambassador / my_green_lab / green_paw), two feed paths (CSV
      import for the pre-loaded ambassador list, user upload for the
      self-service path). Fields: profile_id/first_name/last_name/email
      for individuals, faculty_id/lab_name for labs, source (csv_import
      / user_upload / admin_manual), storage_path (nullable — CSV rows
      have no PDF), valid_through, verified_at/by, uploaded_by/at.
      RLS: public read (for the future directory page), auth insert
      (self-upload), admin update/delete (owns verification).
      Supersedes the pre-existing boolean flags on `profiles` and
      `faculty` — those stay for now but new code should read from
      this table.
- [x] ~~**Ambassador cert upload on submit form** (Sep 29, 2026 AM).~~
      Superseded — the presenter-only widget is replaced by the
      per-author section below.
- [x] **Per-author Ambassador certs (Sep 29, 2026 PM).** New "Green
      Labs Ambassador certifications" section on the submit form
      (between Authors and Abstract). Iterates over every named
      author on the abstract (presenter, coauthors, mentors — CVMBS
      linked mentors use the roster email, non-listed / external
      mentors + coauthors need an email typed on their author row).
      Each row: status badge (Certified from pre-loaded list / Verified /
      Pending review / Not registered), Upload / Replace / Remove
      actions, and a running total at the bottom (10 pts per certified
      author, capped at 100 for the Green Pipette race). Server action
      `recordAmbassadorCertForEmail` handles both self-upload and
      submitter-uploading-on-behalf-of-coauthor. Old `ambassador-upload.tsx`
      deleted. Also added optional email fields to CoauthorState,
      MentorCvmbsState (not_listed mode), MentorExternalState so
      submitters can capture emails inline.
- [x] **Self-delete widened to submitted (Sep 29, 2026 PM).**
      Migration `2026-09-29_owner_delete_submitted.sql` relaxes the
      RLS from status='draft' to status IN ('draft','submitted').
      Submitters can now delete their own abstract while it's still
      pre-finalize; the withdrawal-request flow (admin-approved) only
      fires for finalized rows, since post-finalize the abstract is
      in the printed program + judge assignments. `deleteDraftSubmission`
      renamed → `deleteOwnSubmission`; modal copy updated
      ("Delete submission?" instead of "Delete draft?").
- [x] **Admin cert verification tool (Sep 29, 2026 PM).** New
      `/admin/certifications` page: Pending tab lists every cert with
      verified_at IS NULL (subject name + email, source, uploader,
      date, "View file" link to the storage public URL). Approve
      stamps verified_at + verified_by; Deny wipes both the DB row and
      the storage file. Recently verified tab (last 50) lets admin
      un-verify approvals made by mistake. Also added a card on
      /admin with the pending count so it's discoverable. Closes the
      loop from stage 5b — no more SQL to verify a cert.
- [x] **MGL ambassador CSV loaded (Sep 30, 2026).** 151 rows from
      `docs/MGL_Ambassadors.csv` loaded into `certifications` as
      pre-verified ambassador entries. Schema quirk: the CSV only ships
      first + last name (no emails from the certifying body), so
      migration `2026-09-30_certifications_name_only.sql` relaxes the
      identity CHECK to accept name-only ambassador rows. Loader lives
      in `scripts/load-mgl-ambassadors.mjs` (same shape as the faculty
      loader); generated SQL at `2026-09-30_load_mgl_ambassadors.sql`
      is idempotent per row so re-running only inserts new names when
      the CSV grows. **Downstream implication:** matching a name-only
      cert to a coauthor on an abstract will need human review; that's
      why the `/admin/names` tool exists — a committee member can help
      canonicalize "Jane Smith" ↔ "J. Smith" ↔ "Jane A. Smith". Points
      calc (deferred) will need a name-matching strategy for these
      rows.
- [x] **/green-labs public directory (Sep 30, 2026).** New public
      route showing every verified ambassador (from CSV import + user
      uploads once verified). Alphabetical by last name, grouped by
      last-name initial, with a search box. Explainer block at top
      pulls award structure straight from the About doc — 10 pts per
      ambassador (cap 100) + 100 pts per certified lab, with links to
      the training + certification programs. Added to publicNav so it
      appears in the sidebar for all visitors.
- [x] **About page rewrite (Sep 30, 2026).** Full content update
      from `docs/AboutPageUpdate.docx`. 7 sections in order: Hero
      (heading + 28-year subtitle + 3 quick-fact pills for date /
      venue / free-to-community), About the Event (2 paragraphs +
      Instagram tag link), Awards & Bragging Rights (3 color-accented
      sub-cards: gold Golden Pipette, green Green Pipette with links
      to MGL programs, platinum Platinum Mentoring Award with NEW
      badge), Presenter Awards (prize table + category chips + CVMBS/
      CMB eligibility rules), Watch the Leaderboard callout banner,
      Planning Committee (existing 9 names + friendly subtitle),
      About This Site (updated vibe-coding copy). All external links
      target=_blank; internal links use Next Link.
- [x] **/leaderboard placeholder (Sep 30, 2026).** New route with a
      "Coming soon" card that explains what will land (Golden Pipette
      live + Green Pipette starting Nov 18). Exists so the About
      page's callout banner has somewhere to link. Sidebar entry gets
      a small amber "Soon" pill via a new optional `badge` field on
      `NavItem`. Full leaderboard feature is being scoped by the
      committee — treat this stub as intentional, not stale.
- [x] **committee_member role (Sep 30, 2026).** New role for the
      Research Day committee: admin-like access to `/admin/abstracts`,
      `/admin/names`, and `/admin/certifications` — but NOT
      `/admin/requests` (role requests + withdrawal approvals stay
      admin-only). Migration `2026-09-30_committee_role.sql` widens
      the role CHECK on `user_roles` + `role_requests`, adds a new
      `current_user_has_admin_access()` DB function (= admin OR
      committee_member), and updates the RLS bypasses on submissions
      + certifications + submission_authors to use it. App side:
      `CurrentUser` gets `isCommittee` + `hasAdminAccess` alongside
      `isAdmin`; the sidebar prop renamed `isAdmin` → `showAdminLink`;
      a new `/admin/requests/layout.tsx` gates that subtree admin-only;
      the admin homepage card for role requests is hidden for
      committee-only users. Server actions in `/admin/names` and
      `/admin/certifications` accept committee too; `persistSubmission`
      admin-bypass extends to committee for editing finalized rows.
      `role-request-form.tsx` picker now includes "Committee member".

### Mentor access pattern (Dec 14, 2026)

The RLS helper `current_user_can_access_submission()` grants mentor
read/write access via five paths, in order of coverage:

1. **Admin role** — always.
2. **Submitter** — `submissions.submitter_id = auth.uid()`.
3. **profile_id on author row** — `submission_authors.profile_id = auth.uid()`.
4. **Email match on author row** — `LOWER(sa.email) = LOWER(profiles.email)`.
5. **Faculty link** — `submission_authors.faculty_id` joined to
   `faculty.profile_id = auth.uid()`.

Path 5 is how a Faculty-picker mentor gets access. Path 4 is the belt-and-
suspenders for when either faculty_id OR the faculty-link is broken.

**Four rules that make the pattern robust:**

- `handle_new_user` auto-stamps `faculty.profile_id` on signup when email
  matches — do NOT remove this UPDATE if you ever rewrite the trigger.
  Without it, every CVMBS-faculty mentor is locked out of their mentees'
  abstracts (the bug we fixed Dec 14).
- The submit form MUST block picker-mode mentors who typed without clicking
  a suggestion. Those produce free-text `display_name` rows with NULL
  `faculty_id` that only resolve via name-match backfill, which is
  imperfect.
- The submit form MUST require an email on not-listed mentors. Email is
  the only path 4 affordance for non-faculty mentors (grad students,
  postdocs, external PIs).
- **Only the submitter and admin/committee can rewrite `submission_authors`.**
  Enforced in `persistSubmission` (submit/actions.ts) and mirrored in the
  UI by disabling the Presenter/Mentors/Coauthors sections for non-
  submitter non-admin viewers. Added Dec 14 PM after mentors reviewing
  abstracts accidentally wiped presenter + mentor rows via empty-state
  delete+reinsert — a single accidental keystroke in a picker name input
  clears `faculty_id`/`profile_id` on every change, and `serializeAuthors`
  silently drops rows with empty `display_name`. If you touch
  `persistSubmission`, keep the submitter/admin gate on the author
  replace; the UI lock alone isn't sufficient (any form bug that produces
  empty state would wipe rows again).

See `tasks/mentor-access-handoff-2026-12-14.md` for the full writeup plus
the design items we want in from day 1 of the 2027 build (role-based access
gate, picker-mentor email stamping, pre-event audit, admin mentor dashboard).

### Rich text pattern (Sep 29, 2026)
Reusable across projects — the pattern is: (a) TipTap-backed editor with a
tiny whitelist of marks, (b) `sanitize-html` sanitizer running on both save
AND render, (c) plain TEXT column in Postgres for storage, (d) helpers for
"is empty" and "extract plain text" so search / char counts still work.

**Do NOT use `isomorphic-dompurify` on Vercel.** Its Node build pulls in
`jsdom` v25+ which has an ESM subdep (`@exodus/bytes/encoding-lite.js`)
that breaks `require()` in the Vercel serverless runtime with a
`ERR_REQUIRE_ESM` error. Local `next build` misses this because it uses a
different code path. We shipped that landmine on Sep 29 morning and had
to swap to `sanitize-html` (pure Node, no jsdom, no ESM/CJS problem)
that afternoon. Learned the hard way — keep the pattern on sanitize-html.

- **Source of truth:** `src/lib/rich-text.ts` — allowed tags list,
  `sanitizeRichTextHtml()`, `richTextIsEmpty()`, `richTextToPlainText()`.
  If you paste this into another project, this file plus
  `rich-text-editor.tsx` + `rich-text-view.tsx` is the entire pattern.
- **What's allowed:** `<p> <br> <strong> <em> <sup> <sub>`. Nothing else.
  Deliberately no links, headings, lists, colors, or fonts — abstracts
  should be uniform, and it keeps the injection surface tiny.
- **Editor:** `src/components/rich-text-editor.tsx` — configurable
  single-line (title) or multiline (body). Toolbar: B / I / X² / X₂.
  `immediatelyRender: false` is required to avoid Next.js hydration
  mismatches.
- **Read-only view:** `src/components/rich-text-view.tsx` — sanitizes
  before `dangerouslySetInnerHTML`. Pass `inline` when embedding in
  table cells or headings so the outer `<p>` is stripped.
- **Storage:** unchanged. `submissions.title` and `submissions.abstract`
  are still TEXT — they now hold sanitized HTML instead of plain text.
  Legacy plain-text values render fine (no tags = no marks).
- **Search / filter:** always compare against `richTextToPlainText(html)`.
  The abstracts-browser filter and the withdrawal toast messages both use
  this so the user never sees raw `<em>` in a UI string.
- **Packages:** `@tiptap/react @tiptap/starter-kit
  @tiptap/extension-superscript @tiptap/extension-subscript
  sanitize-html @types/sanitize-html` (v3.31.x TipTap, works with React 19).
- **CSS:** the `.prose-abstract` block in `src/app/globals.css` restores
  italic/sup/sub styling that Tailwind Preflight would otherwise flatten.
  Any read-only view needs this class (RichTextView applies it
  automatically).

### Storage pattern — cert PDFs (Sep 29, 2026)
Reusable across projects that need file uploads with public download URLs.
Applied here for Green Labs certification PDFs.

- **Source of truth:** `supabase/migrations/2026-09-29_certifications_bucket.sql`
  creates the bucket + RLS policies. `src/lib/storage.ts` is the API.
- **Bucket config:** `public=true` (so `getPublicUrl` returns a plain CDN
  URL, no signed-URL round-trip), 10 MB size limit, PDF/PNG/JPEG only.
- **RLS shape:** public read, auth insert, owner-or-admin update+delete.
  Ownership captured by `storage.objects.owner` = `auth.uid()`, set
  automatically on upload.
- **Path convention** is enforced by app code, NOT by RLS — that would
  block legitimate admin-on-behalf-of uploads. See `buildCertificationPath`:
  `ambassadors/{profile_id}/{ts}-{name}` or `labs/{faculty_id}/{ts}-{name}`.
  Timestamp prefix prevents overwrites when re-uploading.
- **App API:** `uploadCertification` (client, takes a browser `File`),
  `getCertificationPublicUrl`, `deleteCertification`,
  `buildCertificationPath` (exposed for constructing paths server-side
  when needed).
- **Not built yet:** a `certifications` table to track "which cert belongs
  to whom, is it verified, valid through when." That's stage 4-5 in the
  Green Labs epic — this bucket + helper are the substrate.

### Migrations applied (in order)
1. `supabase/schema.sql` — Sep 23, 2026 (initial V2 schema)
2. `supabase/migrations/2026-09-24_first_last_name.sql` — first_name/last_name + trigger update
3. `supabase/migrations/2026-09-24_schema_tweaks.sql` — multi-draft, author email, RLS helper, judge_registrations, role_requests
4. `supabase/migrations/2026-09-25_form_updates.sql` — Sep 25, 2026 — presenter program column + widened session_preference CHECK
5. `supabase/migrations/2026-09-28_load_faculty.sql` — Sep 28, 2026 — bulk load of 252 CVMBS faculty (generated by `scripts/load-faculty.mjs`)
6. `supabase/migrations/2026-09-28_withdrawal_and_delete.sql` — Sep 28, 2026 — withdrawal + delete-draft support
7. `supabase/migrations/2026-09-29_author_affiliation.sql` — Sep 29, 2026 — per-author department_id + affiliation
8. `supabase/migrations/2026-09-29_certifications_bucket.sql` — Sep 29, 2026 — certifications Storage bucket + RLS
9. `supabase/migrations/2026-09-29_certifications_table.sql` — Sep 29, 2026 — certifications DB table (backs the bucket with typed metadata)
10. `supabase/migrations/2026-09-29_certifications_self_manage.sql` — Sep 29, 2026 — RLS addendum: uploader can manage own unverified cert
11. `supabase/migrations/2026-09-29_owner_delete_submitted.sql` — Sep 29, 2026 — self-delete widened to include submitted (only finalized still needs withdrawal request)
12. `supabase/migrations/2026-09-30_certifications_name_only.sql` — Sep 30, 2026 — relax ambassador identity CHECK to accept (first + last) name-only rows
13. `supabase/migrations/2026-09-30_load_mgl_ambassadors.sql` — Sep 30, 2026 — 151-row bulk load of the MGL ambassador list (generated by `scripts/load-mgl-ambassadors.mjs`)
14. `supabase/migrations/2026-09-30_committee_role.sql` — Sep 30, 2026 — committee_member role + `current_user_has_admin_access()` helper + RLS bypasses updated to accept it
15. `supabase/migrations/2026-10-12_presenter_previous_rd_count.sql` — Oct 12, 2026 — presenter_previous_rd_count column (secret-badge inputs + player-card veteran tiers)
16. `supabase/migrations/2026-10-12_leaderboard_config.sql` — Oct 12, 2026 — single-row leaderboard config table
17. `supabase/migrations/2026-10-12_leaderboard_green_pipette_flag.sql` — Oct 12, 2026 — show_green_pipette flag
18. `supabase/migrations/2026-10-12_guild_cohorts.sql` — Oct 12, 2026 — Guild Showdown cohort size columns
19. `supabase/migrations/2026-10-13_platinum_mentoring_flag.sql` — Oct 13, 2026 — show_platinum_mentoring flag
20. `supabase/migrations/2026-10-13_dept_turnout_flag.sql` — Oct 13, 2026 — show_dept_turnout flag
21. `supabase/migrations/2026-12-01_oral_review_selections.sql` — Dec 1, 2026 — oral_review_selections table + RLS (admin OR committee_member)
22. `supabase/migrations/2026-12-01_volunteer_roles.sql` — Dec 1, 2026 — volunteer_roles table seeded with 17 event-helper stations for 2027
23. `supabase/migrations/2026-12-01_volunteer_signups.sql` — Dec 1, 2026 — volunteer_signups table (phone collected, admin-only visibility)
24. `supabase/migrations/2026-12-01_judge_status.sql` — Dec 1, 2026 — judge_registrations.status column (pending/approved/backup/declined) + audit cols
25. `supabase/migrations/2026-12-07_submissions_byline.sql` — Dec 7, 2026 — submissions.byline column (submitter-editable printed-program byline)
26. `supabase/migrations/2026-12-14_auto_link_faculty_on_signup.sql` — Dec 14, 2026 — handle_new_user trigger also claims matching faculty row + backfills existing pairs
27. `supabase/migrations/2026-12-14_backfill_freetext_faculty_links.sql` — Dec 14, 2026 — `normalize_person_name()` helper + backfill of free-text mentor rows to faculty roster by name match
28. `supabase/migrations/2026-12-14_mentor_access_data_cleanup.sql` — Dec 14, 2026 — added 6 missing CVMBS faculty + null-email mentor-row email backfill
29. `supabase/migrations/2026-12-14_mentor_email_corrections.sql` — Dec 14, 2026 — corrected 5 faculty emails that were wrong in the roster (McCosh, Hall, Rezende, Bleedorn, Boland)
30. `supabase/migrations/2026-12-14_assignments_released.sql` — Dec 14, 2026 — events.assignments_released_at flag + RLS SELECT policy so presenters can read their own oral_review_selections row after release
31. `supabase/migrations/2026-12-15_presentation_schedule.sql` — Dec 15, 2026 — submissions.assigned_session + submissions.presentation_number + events.schedule_released_at (backs the /admin/scheduling tool; time derived from session in app code, not stored)
32. `supabase/migrations/2026-12-18_submission_authors_select_rls_fix.sql` — Dec 18, 2026 — splits the FOR ALL policy into FOR SELECT (unrestricted via access-helper) + separate write policies that keep the status gate. Fixes author rows silently disappearing for non-admins on finalized/withdrawn abstracts.
33. `supabase/migrations/2026-12-18_load_mentor_names_and_roles.sql` — Dec 18, 2026 — backfills first_name/last_name/full_name/email on 92 signed-up mentor profiles + grants the 'mentor' role in user_roles. Generated by `scripts/load-mentor-profiles.mjs` from `docs/ResearchDay_mentors.xlsx`.
34. `supabase/migrations/2026-12-24_volunteer_backup_count_swag_reception.sql` — Dec 24, 2026 — adds `volunteer_roles.backup_count` (back-filled to `min_count` for existing rows, default 0 for new rows), renames "Sticker distribution" morning + afternoon rows to "Swag distribution", inserts Jan 23 · 3:45 – 4:30 pm award-reception setup role (min_count=4, backup_count=2, sort_order=230).
35. `supabase/migrations/2026-12-27_load_poster_numbers.sql` — Dec 27, 2026 — bulk-updates `assigned_session` + `presentation_number` for 194 poster rows from `docs/poster_numbers.csv`. Generated by `scripts/load-poster-numbers.mjs`; matches by 8-char abstract ID prefix; PL/pgSQL DO block aborts on prefix collision and emits NOTICE on 0-match; idempotent. One row (Lily Stevens, Session I #144) skipped due to Excel scientific-notation corruption of her all-numeric Abstract ID and entered manually via `/admin/scheduling`.

### Deploy
- [x] **Sep 28, 2026 — Vercel cutover done.** `researchday.vercel.app`
      now serves this repo via a **new Vercel project named
      `cvmbs-research-day`** (Next.js). The old Vercel project named
      `researchday` (V1 Vite site, `aimeeoke/ResearchDay`) is dormant —
      leave it alone, it no longer owns the domain. Supabase Auth Site
      URL + Redirect URLs updated to trust the production domain.
      Sep 29, 2026: the dormant `researchday` project fired failed-build
      emails after a stray push — fixed by switching its Framework
      Preset from Vite to Next.js so it stops looking for `dist/`.
- [x] Admin role bootstrapped on prod (Sep 28, 2026) — the `user_roles`
      row exists; sidebar shows Admin link and `/admin/*` is reachable.

### After go-live
- [ ] Sponsors tab (data model + page)
- [ ] Judge signup flow
- [ ] Assignment tools
- [ ] Port scoring portal from research-day-scoring V1
- [ ] Live leaderboard, photo gallery, gamification (Phase 2)

---

## Project Overview

This is V2 of the Research Day system, combining:
- Abstract submission system (replaces MS Forms)
- Judge registration and assignment
- Real-time scoring during the event
- Public conference site (schedule, abstracts, sponsors)

## Repository Info
- Remote: https://github.com/aimeeoke/cvmbs-research-day
- Push using email: aimeeoke@gmail.com

## Supabase Configuration
- **Project Name:** CVMBS-Research-Day
- **Project ID:** nsdiwpykofypspebywki
- **URL:** https://nsdiwpykofypspebywki.supabase.co
- **Dashboard:** https://supabase.com/dashboard/project/nsdiwpykofypspebywki
- **Keys:** `.env.local` holds `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  (browser-safe) and `researchday_secret_key` (server-only, bypasses RLS).
  Rotated Oct 13, 2026 from the legacy anon/service_role JWTs — see commit
  `028f3fd`. Grab current values from Supabase → Settings → API Keys.

## Deployment
- **Vercel:** Not yet configured
- **Production URL:** TBD

## Tech Stack
- **Framework:** Next.js 14 (App Router)
- **Styling:** Tailwind CSS + shadcn/ui
- **Database:** Supabase (PostgreSQL)
- **Auth:** Supabase Auth (magic links)
- **Deployment:** Vercel

## Key Decisions

### Submission Deadlines
- **New submissions:** Close early December (to plan logistics)
- **Edits to existing:** Allowed until January 10th (~2 weeks before event)

### Data Management
- Fresh data each year (no historical migration)
- Export to static file for proceedings/archive after event

### Architecture
- Database is source of truth (no hardcoded data)
- Admin UI for all data changes (no code deploys for data)
- Soft delete with full history preservation
- Year-over-year reusable configuration

## Database

Schema is in `supabase/schema.sql`. Key tables:
- `events` - Multi-year event support
- `profiles` - User accounts (extends Supabase auth)
- `submissions` - Abstract submissions with status workflow
- `judge_registrations` - Judge signup with availability/conflicts
- `judge_assignments` - Who judges whom
- `scores` - Scoring data with weighted criteria

## Development

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.local.example .env.local
# Edit .env.local with your Supabase credentials

# Run development server
npm run dev
```

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
├── components/
│   └── ui/                 # shadcn/ui components
├── lib/
│   ├── supabase/          # Supabase client setup
│   └── types/             # TypeScript type definitions
└── middleware.ts          # Auth middleware
```

## Related Documentation
- See `ARCHITECTURE-V2.md` in the research-day-scoring repo for full architecture plan

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
