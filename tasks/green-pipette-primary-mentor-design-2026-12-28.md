# Green Labs leaderboard — primary-mentor-only credit (design)

**Date:** 2026-12-28
**Status:** approved, ready to plan
**Scope:** change how leaderboard point-attribution is credited to departments; add name-match to the Green Pipette certified-author counter.
**Not in scope:** schema changes for `submission_authors` or `certifications`, lab certifications (My Green Lab labs / Green Paw clinics), self-upload UX, per-abstract credit shown on `/submit` (already correct per user verification).

---

## Problem

Today, `src/lib/leaderboard/credit.ts` (`computeDepartmentCredit`) splits an abstract's department credit across all of its CVMBS mentors' departments — either equally by distinct department or proportionally by mentor count, controlled by a `split_mode` config knob. Three leaderboard cards use it: **Green Pipette**, **Golden Pipette weighting**, and **Dept Turnout**.

The user wants to replace that split with a strict primary-mentor rule: credit **only** Faculty Mentor 1's department. No fallback to other mentors, no fallback to presenter dept.

Separately, `src/lib/leaderboard/green-pipette.ts` undercounts certified authors on abstracts whose matches are name-only against the preloaded MGL ambassador list. The per-abstract UI on `/submit` already uses the shared `authorIdentityKey` name-match helper; the leaderboard code never adopted it. Fix in the same change.

## The rule (final)

For every non-withdrawn abstract on the active event:

1. Find the author row where `is_mentor = true AND mentor_slot = 'cvmbs_1'`.
2. If that row exists AND has `faculty_id` set AND the linked faculty has a `department_id` that is one of the 4 CVMBS depts → credit 100% of this abstract's points to that department.
3. Otherwise → `needsReview = true`, abstract contributes to no department.

No splitting. No fallback to presenter dept. No fallback to Faculty Mentor 2.

## Approach

**Edit `computeDepartmentCredit` in place** (chosen over "add new function alongside" or "per-card functions"). Smallest diff, keeps the shared-function pattern the committee doc describes, no duplication. The `split_mode` config knob becomes dead and is removed (column drop + admin UI removal + type removal).

Signature change — new shape makes the primary-mentor-only intent explicit:

```ts
// before
computeDepartmentCredit(
  input: { mentors: MentorForCredit[]; studentDepartmentId: string | null },
  config: { splitMode: 'equal_by_department' | 'by_mentor' }
): CreditOutput

// after
computeDepartmentCredit(
  input: { primaryMentor: { cvmbsDepartmentId: string | null } | null }
): CreditOutput
```

Return shape (`{ shares, needsReview }`) is identical — `shares` now has 0 or 1 entry, never fractional. Callers' point-distribution loops don't need changes beyond the input they pass.

## Files to change

### Core library
1. **`src/lib/leaderboard/credit.ts`** — rewrite the function body + signature. Drop the `CreditConfig` type. Rewrite worked-example comments.
2. **`src/lib/leaderboard/green-pipette.ts`** — pick `mentor_slot` into the author query. Find the `cvmbs_1` row. Pass `primaryMentor` to the credit function. Drop the `config.split_mode` read. **Also:** add name-match to the certified-author matcher (select `first_name` + `last_name` on certs and derive author name keys, build a `certByNameKey: Set<string>` alongside `certByEmail` + `certByProfile`, consult it in the per-author matching block).
3. **`src/lib/leaderboard/dept-turnout.ts`** — same call-site changes as green-pipette (minus the name-match work, which is Green Pipette-specific).

### Config / admin surface
4. **`src/lib/leaderboard/config.ts`** — remove `split_mode` from the config type + any reader.
5. **`src/app/(app)/admin/leaderboard/actions.ts`** — remove `split_mode` from the update form schema.
6. **`src/app/(app)/admin/leaderboard/config-form.tsx`** — remove the split-mode `<select>` block.
7. **`src/app/(app)/admin/leaderboard/page.tsx`** — stop passing `split_mode` to the client component.

### Card UX
8. **`src/components/leaderboard/green-pipette.tsx`** — needs-review copy update:
   > "N abstracts contributed to no department (Faculty Mentor 1 isn't a CVMBS faculty)."
9. **`src/components/leaderboard/dept-turnout.tsx`** — same copy update.

### Migration
10. **`supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql`** — `ALTER TABLE leaderboard_config DROP COLUMN IF EXISTS split_mode;`. Single statement.

## Legacy data

Post-Oct-16-2026 mentor rows all carry `mentor_slot`. Pre-Oct-16 drafts may not. Per-session decision: **no backfill migration**. Any abstract whose mentors are all untagged lands in needs-review; admin resaves the row via `/admin/abstracts/[id]` which runs through the serializer and stamps the tag. If the needs-review count after deploy is high enough to warrant it, do a backfill migration as a follow-up.

## Testing plan

1. `npm run dev` — load `/leaderboard`. Both Green Pipette and Dept Turnout render. Point totals likely shift.
2. Pick an abstract whose Mentor 1 is "Not listed" or non-CVMBS — confirm it lands in the needs-review line.
3. `/admin/leaderboard` loads with the split-mode dropdown gone, no crash.
4. Optional pre-deploy SQL in Supabase:
   ```sql
   SELECT COUNT(*) FROM submissions s
   WHERE s.event_id = (SELECT id FROM events WHERE is_active) AND s.status <> 'withdrawn'
     AND NOT EXISTS (
       SELECT 1 FROM submission_authors sa
       JOIN faculty f ON sa.faculty_id = f.id
       WHERE sa.submission_id = s.id AND sa.mentor_slot = 'cvmbs_1'
         AND f.department_id IS NOT NULL
     );
   ```
   Shows how many abstracts will flip from "credited" to "needs review" under the new rule. If surprising, pause and discuss.
5. `npm run build` passes cleanly.

## Deploy sequence

1. Commit + push code.
2. Wait for Vercel deploy.
3. Run migration `2026-12-28_leaderboard_split_mode_drop.sql` in Supabase SQL editor.

Order matters — reverse order would break `/admin/leaderboard` during the window because it still reads `split_mode`.

## Rollback

`git revert` the commit, push. If the column drop already ran, re-add it manually in Supabase:
```sql
ALTER TABLE leaderboard_config ADD COLUMN split_mode TEXT NOT NULL DEFAULT 'equal_by_department';
```
Not destructive — column was unused data.

## Non-goals (explicit)

- Not fixing the self-upload email-required flow (separate bug).
- Not loading lab certifications (`my_green_lab`, `green_paw`).
- Not changing the per-abstract credit shown on `/submit` (already correct).
- Not building an admin needs-review drill-down page (wait and see how high the count goes).
- Not backfilling legacy mentor_slot tags (same — wait and see).
