# Leaderboard primary-mentor credit + Green Pipette name-match — implementation plan

> **For Sonnet:** This is an executable implementation plan. Work through the
> steps in order. The design is already approved and lives in
> `tasks/green-pipette-primary-mentor-design-2026-12-28.md` — read it first
> so you have the "why" context, then come back here for "what to do."

**Date:** 2026-12-28
**Target branch:** `main` (direct push, no PR — small user base, easy revert)
**Prereqs:** working tree clean after commit `ade234b` (design doc), main at or ahead of that.
**Supabase migration required** — but runs AFTER code deploy, not before. See "Deploy sequence" at the bottom.

---

## Goal

Replace the shared `computeDepartmentCredit` function in
`src/lib/leaderboard/credit.ts` so it credits points to **Faculty Mentor 1's
CVMBS department only** instead of splitting across all mentor depts. Affects
three leaderboard cards (Green Pipette, Golden Pipette weighting, Dept Turnout)
since they all call this function. Also add name-matching to the Green
Pipette certified-author counter so preloaded MGL ambassadors (no email) are
counted.

## Context Sonnet needs

### What the user is building

This is **CVMBS Research Day** — a conference-management web app for Colorado
State University's College of Veterinary Medicine and Biomedical Sciences.
Next.js 16 (App Router) + Supabase + Tailwind. Deployed on Vercel. Main
project context lives in `CLAUDE.md` at the repo root — read the "Progress &
Next Steps" section for current state. No unit tests in this project;
verification is `npm run build` (TypeScript + Next.js build) plus browser
smoke tests.

### What the user is NOT asking you to do

- Don't restructure the `submission_authors` or `certifications` tables.
- Don't touch the per-abstract credit shown in `author-certs-section.tsx` on
  `/submit` — it's already correct and the user verified it.
- Don't build an admin "needs review" drill-down page. Leaderboard just
  surfaces the count; follow-up if the number is large after deploy.
- Don't backfill legacy mentor_slot tags. Same philosophy — see post-deploy.
- Don't add fallback logic (Mentor 2, student dept, etc.). The rule is
  strict primary-mentor-only.
- Don't load lab certifications (`my_green_lab`, `green_paw`) — separate
  future work.
- Don't fix the self-upload email-required flow — separate bug.

### Files you'll touch

**Core library (3 files):**
- `src/lib/leaderboard/credit.ts`
- `src/lib/leaderboard/green-pipette.ts`
- `src/lib/leaderboard/dept-turnout.ts`

**Config / admin surface (4 files):**
- `src/lib/leaderboard/config.ts`
- `src/app/(app)/admin/leaderboard/actions.ts`
- `src/app/(app)/admin/leaderboard/config-form.tsx`
- `src/app/(app)/admin/leaderboard/page.tsx`

**Card UX copy (2 files):**
- `src/components/leaderboard/green-pipette.tsx`
- `src/components/leaderboard/dept-turnout.tsx`

**New migration (1 file):**
- `supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql`

Every file above must be read in full before you edit it. Don't trust the
specific snippets in this plan to be byte-exact — they're for guidance.

---

## The rule you're implementing (verbatim from design)

For every non-withdrawn abstract on the active event:

1. Find the author row where `is_mentor = true AND mentor_slot = 'cvmbs_1'`.
2. If that row exists AND has `faculty_id` set AND the linked faculty has a
   `department_id` that is one of the 4 CVMBS depts → credit 100% of this
   abstract's points to that department.
3. Otherwise → `needsReview = true`, abstract contributes to no department.

No splitting. No fallback to presenter dept. No fallback to Faculty Mentor 2.

---

## Pre-flight (do this before writing code)

### Step 0 — Report the impact count

Before touching code, let the user run this in the Supabase SQL editor so they
see how many abstracts will flip from "credited" to "needs review":

```sql
SELECT
  (
    SELECT COUNT(*) FROM submissions s
    WHERE s.event_id = (SELECT id FROM events WHERE is_active)
      AND s.status <> 'withdrawn'
  ) AS total_active_abstracts,
  (
    SELECT COUNT(*) FROM submissions s
    WHERE s.event_id = (SELECT id FROM events WHERE is_active)
      AND s.status <> 'withdrawn'
      AND NOT EXISTS (
        SELECT 1 FROM submission_authors sa
        JOIN faculty f ON sa.faculty_id = f.id
        WHERE sa.submission_id = s.id
          AND sa.mentor_slot = 'cvmbs_1'
          AND f.department_id IS NOT NULL
      )
  ) AS will_be_needs_review;
```

**Tell the user the result before you start coding.** If `will_be_needs_review`
is more than ~10% of total, pause and discuss whether the "no fallback" rule
is still what they want. (They already confirmed it is, but surprise numbers
are a good checkpoint.)

If the user wants to proceed, continue to Step 1.

---

## Implementation steps

The whole code change is small enough to land as a single commit. Build must
pass before you commit; don't commit a partial state that would break the
build.

### Step 1 — Rewrite `credit.ts`

File: `src/lib/leaderboard/credit.ts`

Read the file first. The current exports are:

```ts
export type MentorForCredit = { cvmbsDepartmentId: string | null }
export type CreditInput = { mentors: MentorForCredit[]; studentDepartmentId: string | null }
export type CreditConfig = { splitMode: 'equal_by_department' | 'by_mentor' }
export type CreditOutput = { shares: Record<string, number>; needsReview: boolean }
export function computeDepartmentCredit(input: CreditInput, config: CreditConfig): CreditOutput
```

Replace the entire file body with:

```ts
// Shared department-credit function for leaderboard scoring. Every
// competition that credits points to departments — Green Pipette, Golden
// Pipette (as weights on the per-presenter averages), and Department
// Turnout — reads from this.
//
// The rule (Dec 28, 2026 rewrite):
//   1. Find the abstract's Faculty Mentor 1 (mentor_slot='cvmbs_1').
//   2. If that mentor is CVMBS faculty with a known CVMBS department →
//      100% of the abstract's points go to that department.
//   3. Otherwise → needsReview=true, abstract contributes to no one.
//
// The previous version split across all CVMBS mentor departments with a
// configurable split_mode. That knob and its config column were removed
// (migration 2026-12-28_leaderboard_split_mode_drop.sql) along with the
// per-mentor list input — this function only cares about the primary.
//
// Return shape is kept identical (shares + needsReview) so existing
// point-distribution loops in callers don't need changes beyond the input
// they pass.

export type PrimaryMentor = {
  /** CVMBS faculty department id, or null if this mentor is external, non-
   *  CVMBS, or a faculty row with no department. */
  cvmbsDepartmentId: string | null
}

export type CreditInput = {
  /** The Faculty Mentor 1 row, or null if the abstract has no such mentor. */
  primaryMentor: PrimaryMentor | null
}

export type CreditOutput = {
  /** Department id → share. Has either 0 entries (needs review) or 1 entry
   *  with share=1. The shape is a map rather than a single id so callers'
   *  existing distribution loops keep working unchanged. */
  shares: Record<string, number>
  /** True when the abstract contributes to no department. Admin should see
   *  this count surfaced on the leaderboard card. */
  needsReview: boolean
}

export function computeDepartmentCredit(input: CreditInput): CreditOutput {
  const deptId = input.primaryMentor?.cvmbsDepartmentId ?? null
  if (!deptId) return { shares: {}, needsReview: true }
  return { shares: { [deptId]: 1 }, needsReview: false }
}

// ============================================
// Worked examples:
//
// 1. Faculty Mentor 1 is a MIP faculty:
//    { primaryMentor: { cvmbsDepartmentId: 'mip-id' } }
//    → { shares: { 'mip-id': 1 }, needsReview: false }
//
// 2. Faculty Mentor 1 is "Not listed" (no faculty_id):
//    { primaryMentor: { cvmbsDepartmentId: null } }
//    → { shares: {}, needsReview: true }
//
// 3. No Faculty Mentor 1 at all (legacy draft or malformed):
//    { primaryMentor: null }
//    → { shares: {}, needsReview: true }
// ============================================
```

Removed: `MentorForCredit`, `CreditConfig`, the `studentDepartmentId` field, the
split-mode branches. The old `MentorForCredit` name does not need to stay —
no one outside this file imports it (verify with
`grep -rn "MentorForCredit" src`).

### Step 2 — Update `green-pipette.ts` caller

File: `src/lib/leaderboard/green-pipette.ts`

Read the file in full first. You need to make three changes:

**2a. Pull `mentor_slot` + name fields into the author query.** Current
`.select(...)` on `submission_authors` doesn't include `mentor_slot`. Add it,
plus `display_name` so you can name-match coauthors who aren't linked by
`faculty_id`:

```
submission_authors (
  profile_id, email, is_mentor, is_presenter, faculty_id,
  display_name, mentor_slot,
  faculty:faculty_id ( department_id, email, full_name )
)
```

(Added `mentor_slot`, `display_name`, and `full_name` on the faculty join.
The faculty `full_name` is used for the name-match on linked mentors —
their row's `display_name` might be a typed version, so faculty roster is
more reliable.)

**2b. Pass primary mentor to the credit function.** Replace the current
`mentorInputs` + `computeDepartmentCredit` call block with:

```ts
const primaryMentor = authors.find(
  (a) => a.is_mentor && (a as AuthorRow & { mentor_slot: string | null }).mentor_slot === 'cvmbs_1'
)
const credit = computeDepartmentCredit({
  primaryMentor: primaryMentor
    ? { cvmbsDepartmentId: primaryMentor.faculty?.department_id ?? null }
    : null,
})
```

Also update the `AuthorRow` type at the top of the loop to include the
new fields:

```ts
type AuthorRow = {
  profile_id: string | null
  email: string | null
  is_mentor: boolean
  is_presenter: boolean
  faculty_id: string | null
  display_name: string | null
  mentor_slot: 'cvmbs_1' | 'cvmbs_2' | 'external' | null
  faculty: {
    department_id: string | null
    email: string | null
    full_name: string | null
  } | null
}
```

Delete the `config.split_mode` read + the `{ splitMode: ... }` argument. The
`getLeaderboardConfig()` call stays — it still returns `ambassador_cap`.

**2c. Add name-match to the certified-author matcher.** At the top of the
file, the current cert-load block builds `certByProfile: Set<string>` and
`certByEmail: Set<string>`. Add name-match alongside:

```ts
import { nameMatchKey } from '@/lib/name-match'

// ... inside getGreenPipette after loading certRows ...

const { data: certRows } = await supabase
  .from('certifications')
  .select('profile_id, email, first_name, last_name, verified_at')
  .eq('kind', 'ambassador')
  .not('verified_at', 'is', null)

const certByProfile = new Set<string>()
const certByEmail = new Set<string>()
const certByNameKey = new Set<string>()  // NEW
const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
let newThisWeek = 0
for (const c of certRows ?? []) {
  if (c.profile_id) certByProfile.add(c.profile_id as string)
  if (c.email) certByEmail.add((c.email as string).toLowerCase())
  const nk = nameMatchKey(
    c.first_name as string | null,
    c.last_name as string | null
  )
  if (nk) certByNameKey.add(nk)
  if (c.verified_at && new Date(c.verified_at as string).getTime() >= weekAgo) {
    newThisWeek++
  }
}
```

Then in the per-author matching block inside `for (const s of subs)`, add a
name-key fallback after the existing email checks:

```ts
for (const a of authors) {
  if (a.profile_id && certByProfile.has(a.profile_id)) {
    matchedIdentities.add(`p:${a.profile_id}`)
    continue
  }
  const emailLc = a.email?.toLowerCase() ?? null
  if (emailLc && certByEmail.has(emailLc)) {
    matchedIdentities.add(`e:${emailLc}`)
    continue
  }
  const facultyEmailLc = a.faculty?.email?.toLowerCase() ?? null
  if (facultyEmailLc && certByEmail.has(facultyEmailLc)) {
    matchedIdentities.add(`e:${facultyEmailLc}`)
    continue
  }
  // NEW: name-match. Prefer the linked faculty's canonical full_name when
  // available; otherwise parse the author's own display_name.
  const nameSource = a.faculty?.full_name ?? a.display_name ?? ''
  const parts = nameSource.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    const last = parts[parts.length - 1]
    const first = parts.slice(0, -1).join(' ')
    const nk = nameMatchKey(first, last)
    if (nk && certByNameKey.has(nk)) {
      matchedIdentities.add(`n:${nk}`)
      continue
    }
  }
}
```

The `p:` / `e:` / `n:` prefixes on the identity key prevent an author with
both an email cert and a name cert from double-counting.

### Step 3 — Update `dept-turnout.ts` caller

File: `src/lib/leaderboard/dept-turnout.ts`

Read it first. Apply the same pattern as green-pipette (minus the
name-match work — dept-turnout counts abstracts, not ambassadors):

1. Pull `mentor_slot` into the author query.
2. Find the `cvmbs_1` row.
3. Pass `primaryMentor` to `computeDepartmentCredit`.
4. Delete the `config.split_mode` read + `{ splitMode: ... }` argument.

### Step 4 — Remove `split_mode` from the config type

File: `src/lib/leaderboard/config.ts`

Read it. Remove the `split_mode: 'equal_by_department' | 'by_mentor'` entry
from the config type. If `getLeaderboardConfig()` selects `*` from the table,
you can leave the SQL as-is (dropped column just won't appear in the result);
if it has an explicit column list, remove `split_mode` from that list.

### Step 5 — Remove `split_mode` from the admin leaderboard page

Files (read all three, then edit):
- `src/app/(app)/admin/leaderboard/actions.ts`
- `src/app/(app)/admin/leaderboard/config-form.tsx`
- `src/app/(app)/admin/leaderboard/page.tsx`

In each: remove every reference to `split_mode`. In `config-form.tsx`, that
includes the `<select>` block and its label. In `actions.ts`, remove it from
the form schema and from the UPDATE payload. In `page.tsx`, remove it from
the props passed into the client component.

### Step 6 — Update needs-review copy on the two cards

File: `src/components/leaderboard/green-pipette.tsx`

Around line 82–86, replace:

```
{result.needsReviewCount} abstract{result.needsReviewCount === 1 ? '' : 's'} contributed to no department (no CVMBS mentor + no CVMBS presenter dept).
```

with:

```
{result.needsReviewCount} abstract{result.needsReviewCount === 1 ? '' : 's'} contributed to no department (Faculty Mentor 1 isn't a CVMBS faculty).
```

File: `src/components/leaderboard/dept-turnout.tsx`

Around line 74–77, find the equivalent copy and apply the same rewrite.

### Step 7 — Create the migration file

File: `supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql`

```sql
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
```

### Step 8 — Build check

Run:

```bash
npm run build
```

Expected: `Compiled successfully` with no new TypeScript errors. Pre-existing
`Date.now()` lint warnings in `submit/page.tsx:149` and `submit-form.tsx`
(inside StatusHeader) are known and NOT in scope — leave them alone.

If TypeScript errors surface, they're almost certainly from a caller of
`computeDepartmentCredit` or a file that reads `split_mode` that this plan
missed. Fix them before continuing. Run `grep -rn "computeDepartmentCredit\|split_mode\|splitMode" src` to find stragglers.

### Step 9 — Browser smoke test

Start dev server:

```bash
npm run dev
```

Click through these flows. If any fail, **do not commit**:

1. **`/leaderboard`** — page renders. Green Pipette card and Dept Turnout
   card both show point totals. Numbers may be different from before (that's
   expected under the new rule).
2. **Needs-review line on Green Pipette** — if the count is >0, the amended
   copy shows: `"N abstract(s) contributed to no department (Faculty Mentor 1 isn't a CVMBS faculty)."`
3. **Spot-check an abstract** — pick one with a known CVMBS Mentor 1. Open
   `/admin/abstracts/[id]`, note Mentor 1's department. Confirm that dept's
   total on the Green Pipette card went up (or unchanged if nothing shifted
   for that dept overall).
4. **Spot-check a "not listed" Mentor 1 abstract** — pick one. It should
   be counted in needs-review.
5. **`/admin/leaderboard`** — page renders. The split-mode dropdown is gone.
   No console errors. Submit the config form — it should save successfully
   (confirming no stale `split_mode` reference in the write path).

### Step 10 — Commit and push

```bash
git add src/lib/leaderboard/credit.ts src/lib/leaderboard/green-pipette.ts src/lib/leaderboard/dept-turnout.ts src/lib/leaderboard/config.ts "src/app/(app)/admin/leaderboard/actions.ts" "src/app/(app)/admin/leaderboard/config-form.tsx" "src/app/(app)/admin/leaderboard/page.tsx" src/components/leaderboard/green-pipette.tsx src/components/leaderboard/dept-turnout.tsx supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql
```

Commit message (use a HEREDOC so the body lines preserve formatting):

```bash
git commit -m "$(cat <<'EOF'
Leaderboard: primary-mentor-only credit + Green Pipette name-match

Rewrite computeDepartmentCredit to credit Faculty Mentor 1's CVMBS
department only, no splitting across mentors, no fallback. Abstracts
whose Mentor 1 isn't a CVMBS faculty fall into needs-review. Affects
all three callers — Green Pipette (ambassador points), Golden Pipette
weighting, and Dept Turnout — since they share the function.

Also folds name-matching into the Green Pipette certified-author
matcher so preloaded MGL ambassadors (no email) are counted. The
per-abstract UI already did this via authorIdentityKey; the leaderboard
was the outlier.

The split_mode config knob is removed (type, admin UI, DB column).
Migration 2026-12-28_leaderboard_split_mode_drop.sql drops the column
after code deploys — do not run it before.

Design: tasks/green-pipette-primary-mentor-design-2026-12-28.md

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

Push:

```bash
git push
```

Vercel auto-deploys.

### Step 11 — Wait for Vercel, then run the migration

1. Watch Vercel dashboard (or `gh pr list` isn't useful here since we push to
   main directly) — wait for the deploy to finish, ~2 min.
2. Open Supabase SQL editor.
3. Paste the contents of `supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql`
   and run it.
4. Confirm the column is gone:
   ```sql
   SELECT column_name FROM information_schema.columns
   WHERE table_name = 'leaderboard_config';
   ```
   Expected: `split_mode` is NOT in the result.
5. Re-visit `/admin/leaderboard` — still loads cleanly (the config page no
   longer reads or writes `split_mode` as of step 5).

### Step 12 — Verify in production

Visit the live site:
- `/leaderboard` — cards render with new totals.
- Check Needs-Review count. Report the number back to the user. If it's
  surprisingly high (more than ~10% of total abstracts), flag it and offer
  the follow-up options from the design doc (backfill migration for legacy
  mentor_slot, or admin resave campaign).

---

## Deploy sequence summary

1. Push code commit → Vercel deploys.
2. **After** Vercel finishes, run the migration in Supabase.

Running the migration FIRST would break `/admin/leaderboard` during the
window because that page still reads `split_mode`. Since the user is the
primary admin, they'll notice immediately, but it's unnecessary breakage.

## Rollback

```bash
git revert <commit-sha>
git push
```

If the column was already dropped:
```sql
ALTER TABLE leaderboard_config
  ADD COLUMN split_mode TEXT NOT NULL DEFAULT 'equal_by_department';
```

## What NOT to do (summary)

- Don't add fallback logic — rule is strict primary-mentor-only.
- Don't change the per-abstract UI in `/submit` — it was already correct.
- Don't restructure schemas.
- Don't backfill legacy `mentor_slot` tags — see post-deploy decision.
- Don't build an admin needs-review drill-down.
- Don't fix the self-upload email-required flow.
- Don't load lab certifications.
- Don't skip the browser smoke test. The TypeScript build catches signature
  mismatches, not whether the leaderboard renders.
- Don't skip the pre-flight SQL count. The user needs to see the impact
  before you push.
