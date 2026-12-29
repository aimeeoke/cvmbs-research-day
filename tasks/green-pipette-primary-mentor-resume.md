# Green Pipette primary-mentor — RESUME doc

> **For the model picking this up:** Read this FIRST, then
> `tasks/green-pipette-primary-mentor-plan-2026-12-28.md` (the original
> plan) and `tasks/green-pipette-primary-mentor-design-2026-12-28.md`
> (the design) for full context. The Opus session that started this
> hit repeated classifier false-positives and stopped mid-smoke-test;
> picking up with Sonnet to finish.

## Where we are RIGHT NOW

**Branch:** `main`, 2 commits ahead of `origin/main` (design doc + plan doc, both already committed, not yet pushed).

**Working tree: uncommitted but known-good.** Steps 1–8 of the plan were executed. `npm run build` passed cleanly at the end of step 8 — no TS errors, no new warnings. The smoke test (step 9) was partially done, and it surfaced a scope change (see next section).

**Files modified and ready to commit:**

- `src/lib/leaderboard/credit.ts` — rewritten; new signature `computeDepartmentCredit({ primaryMentor }) → { shares, needsReview }`
- `src/lib/leaderboard/green-pipette.ts` — updated caller + added name-match (`certByNameKey` set, uses `nameMatchKey` from `@/lib/name-match`)
- `src/lib/leaderboard/dept-turnout.ts` — updated caller (no name-match; that's Green Pipette-specific)
- `src/lib/leaderboard/config.ts` — removed `split_mode` from the `LeaderboardConfig` type
- `src/app/(app)/admin/leaderboard/actions.ts` — removed `split_mode` from `LeaderboardConfigUpdate`
- `src/app/(app)/admin/leaderboard/config-form.tsx` — removed the `<select>` for split mode
- `src/app/(app)/admin/leaderboard/page.tsx` — stopped passing `split_mode` into the client component
- `src/components/leaderboard/green-pipette.tsx` — updated needs-review copy (but see "scope change" below — this copy will be REMOVED entirely)
- `src/components/leaderboard/dept-turnout.tsx` — updated needs-review copy (same — will be removed)

**New file (untracked):**
- `supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql` — one-line `DROP COLUMN IF EXISTS split_mode`

**Smoke-test results so far (Aimee's feedback):**
- `/leaderboard` renders ✅
- `/admin/leaderboard` renders ✅
- Needs-review count on Green Pipette card is **18 abstracts** (out of 227 = 7.9%).
- Aimee identified 2 of those 18 as data issues: **Sue VandeWoude** should be in MIP, **Michael Lappin** should be in CS. Their `faculty` rows have `department_id = NULL`. She'll fix those directly in Supabase.
- The remaining ~6 unassigned abstracts have no way for Aimee to identify from the public page — she needs a drill-down surface.

## Scope change (new work required before commit)

Aimee asked for two UX changes:

1. **Remove the needs-review message from the public `/leaderboard` cards** (Green Pipette + Dept Turnout). It's not useful for the general audience.
2. **Add a needs-review surface to `/admin/leaderboard`** — a drill-down list showing which specific abstracts have `mentor_slot='cvmbs_1'` missing OR with no CVMBS dept. Each row should link to `/admin/abstracts/[id]` so she can fix.

**Fields each needs-review row should show:**
- Presenter name (plain text, from `richTextToPlainText(submissions.title)` isn't right — use the submission_authors row where `is_presenter=true`, their `display_name`)
- Title (plain text — pass through `richTextToPlainText` since titles are sanitized HTML; helper is in `src/lib/rich-text.ts`)
- Why it's unassigned (e.g., "No Faculty Mentor 1", "Mentor 1 is Not-listed", "Mentor 1's faculty has no department")
- Link to `/admin/abstracts/[id]` as an inline `<Link>`.

**Implementation notes:**
- The query can live inside the server-component `admin/leaderboard/page.tsx` OR in a new helper under `src/lib/leaderboard/` (e.g., `needs-review-abstracts.ts`). Prefer the helper so it's reusable and testable. Should NOT duplicate the matching logic in `green-pipette.ts` — call a shared query that both can use, OR just inline it in the helper since it's small.
- Sort the list by presenter last name for easy scanning.
- Section on `/admin/leaderboard` should go below the existing config form, under a header like "Leaderboard · abstracts needing review" with a short explainer: *"These abstracts don't contribute to any department's leaderboard total because Faculty Mentor 1 isn't a CVMBS faculty with a known department. Fix by opening the abstract and re-picking Mentor 1 from the CVMBS roster, OR by updating the faculty row directly in Supabase."*

**The needs-review copy that was updated in the two card components will now be REMOVED entirely** (both `green-pipette.tsx` line ~82 block and `dept-turnout.tsx` line ~74 block — delete the whole `{result.needsReviewCount > 0 && ...}` conditional block). The data is still computed server-side (needed for the admin surface), just not rendered on the public cards.

---

## Remaining steps to ship

### A. Implement the scope change

**A1. Remove needs-review block from `/components/leaderboard/green-pipette.tsx`.** Delete the entire `{result.needsReviewCount > 0 && (...)}` block (around lines 82–86 as of the uncommitted state). The card ends cleanly after the "Become an Ambassador" footer.

**A2. Remove needs-review block from `/components/leaderboard/dept-turnout.tsx`.** Same — delete the `{result.needsReviewCount > 0 && (...)}` conditional (around lines 74–79).

**A3. Create a shared needs-review query.** New file: `src/lib/leaderboard/needs-review-abstracts.ts`:

```typescript
import { createClient } from '@/lib/supabase/server'

export type NeedsReviewAbstract = {
  submissionId: string
  presenterName: string | null
  titlePlain: string
  reason: 'no_mentor_1' | 'mentor_1_not_listed' | 'mentor_1_no_dept'
  reasonLabel: string
}

export async function getNeedsReviewAbstracts(): Promise<NeedsReviewAbstract[]> {
  const supabase = await createClient()
  const { data: event } = await supabase
    .from('events').select('id').eq('is_active', true).maybeSingle()
  if (!event) return []

  const { data: subs } = await supabase
    .from('submissions')
    .select(`id, title, status,
       submission_authors (
         display_name, is_presenter, is_mentor, mentor_slot, faculty_id,
         faculty:faculty_id ( department_id )
       )`)
    .eq('event_id', event.id)
    .neq('status', 'withdrawn')

  type AuthorRow = {
    display_name: string | null
    is_presenter: boolean
    is_mentor: boolean
    mentor_slot: 'cvmbs_1' | 'cvmbs_2' | 'external' | null
    faculty_id: string | null
    faculty: { department_id: string | null } | null
  }

  // Lazy import to avoid pulling the full rich-text module into this leaf.
  const { richTextToPlainText } = await import('@/lib/rich-text')

  const out: NeedsReviewAbstract[] = []
  for (const s of subs ?? []) {
    const authors = ((s as unknown as { submission_authors: AuthorRow[] })
      .submission_authors ?? []) as AuthorRow[]
    const primary = authors.find(a => a.is_mentor && a.mentor_slot === 'cvmbs_1')
    const deptId = primary?.faculty?.department_id ?? null
    if (deptId) continue  // creditable — skip

    let reason: NeedsReviewAbstract['reason']
    let label: string
    if (!primary) {
      reason = 'no_mentor_1'
      label = 'No Faculty Mentor 1 row'
    } else if (!primary.faculty_id) {
      reason = 'mentor_1_not_listed'
      label = 'Mentor 1 is "Not listed" (no faculty link)'
    } else {
      reason = 'mentor_1_no_dept'
      label = 'Mentor 1 faculty has no CVMBS department set'
    }

    const presenter = authors.find(a => a.is_presenter)?.display_name ?? null
    const titlePlain = richTextToPlainText((s as { title: string | null }).title ?? '')
    out.push({
      submissionId: (s as { id: string }).id,
      presenterName: presenter,
      titlePlain,
      reason,
      reasonLabel: label,
    })
  }

  // Sort by presenter last name, then title.
  out.sort((a, b) => {
    const la = (a.presenterName ?? '').split(/\s+/).pop() ?? ''
    const lb = (b.presenterName ?? '').split(/\s+/).pop() ?? ''
    return la.toLowerCase().localeCompare(lb.toLowerCase())
      || a.titlePlain.toLowerCase().localeCompare(b.titlePlain.toLowerCase())
  })
  return out
}
```

**A4. Render the drill-down on `/admin/leaderboard/page.tsx`.** Below the `<LeaderboardConfigForm>`, add:

```tsx
import Link from 'next/link'
import { getNeedsReviewAbstracts } from '@/lib/leaderboard/needs-review-abstracts'

// ... inside the page component, after loading config:
const needsReview = await getNeedsReviewAbstracts()

// ... in the JSX, below <LeaderboardConfigForm ... />:
<section className="space-y-3">
  <h2 className="text-xl font-semibold text-gray-900">
    Abstracts needing review ({needsReview.length})
  </h2>
  <p className="text-sm text-gray-600">
    These abstracts don&apos;t contribute to any department&apos;s leaderboard total
    because Faculty Mentor 1 isn&apos;t a CVMBS faculty with a known department.
    Fix by opening the abstract and re-picking Mentor 1 from the CVMBS roster,
    OR by updating the faculty row directly in Supabase.
  </p>
  {needsReview.length === 0 ? (
    <p className="text-sm text-gray-500 italic">Nothing to review — every abstract is credited.</p>
  ) : (
    <ul className="divide-y divide-gray-200 border border-gray-200 rounded-md bg-white">
      {needsReview.map(a => (
        <li key={a.submissionId} className="p-3 text-sm flex flex-col sm:flex-row sm:items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="font-medium text-gray-900">
              {a.presenterName ?? <em className="text-gray-400">(no presenter)</em>}
            </div>
            <div className="text-xs text-gray-600 truncate">{a.titlePlain}</div>
            <div className="text-xs text-amber-800 mt-0.5">{a.reasonLabel}</div>
          </div>
          <Link
            href={`/admin/abstracts/${a.submissionId}`}
            className="text-xs font-medium text-[#1E4D2B] hover:underline flex-shrink-0"
          >
            Open abstract →
          </Link>
        </li>
      ))}
    </ul>
  )}
</section>
```

Grep for existing styling patterns on `/admin/leaderboard/page.tsx` or `/admin/requests/page.tsx` — match whatever list pattern that app already uses so it feels consistent.

### B. Re-run smoke test with the new scope

1. `/leaderboard` — Green Pipette and Dept Turnout cards no longer show the needs-review line.
2. `/admin/leaderboard` — the new "Abstracts needing review" section is below the config form, populated with the current ~18 entries (will drop to 16 after Aimee fixes the two faculty rows, then 10 after she re-picks Mentor 1 on the Sue/Michael abstracts — or possibly fewer if some of the remaining 6 are also fixable).
3. Each row's "Open abstract →" link navigates to `/admin/abstracts/[id]`.
4. `npm run build` passes.

### C. Commit + push

Single commit for the whole primary-mentor change including the admin drill-down. Suggested message (adjust `Co-Authored-By` to match the actual executing model):

```bash
git add src/lib/leaderboard/credit.ts src/lib/leaderboard/green-pipette.ts src/lib/leaderboard/dept-turnout.ts src/lib/leaderboard/config.ts src/lib/leaderboard/needs-review-abstracts.ts "src/app/(app)/admin/leaderboard/actions.ts" "src/app/(app)/admin/leaderboard/config-form.tsx" "src/app/(app)/admin/leaderboard/page.tsx" src/components/leaderboard/green-pipette.tsx src/components/leaderboard/dept-turnout.tsx supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql
```

Commit message (HEREDOC to preserve formatting):

```
Leaderboard: primary-mentor-only credit + admin needs-review surface

Rewrite computeDepartmentCredit to credit Faculty Mentor 1's CVMBS
department only, no splitting across mentors, no fallback. Abstracts
whose Mentor 1 isn't a CVMBS faculty are surfaced on /admin/leaderboard
with a drill-down link; public cards no longer show the needs-review
count.

Also folds name-matching into the Green Pipette certified-author matcher
so preloaded MGL ambassadors (no email) are counted. The per-abstract
UI already did this via authorIdentityKey; the leaderboard was the outlier.

The split_mode config knob is removed (type, admin UI, DB column).
Migration 2026-12-28_leaderboard_split_mode_drop.sql drops the column
after code deploys — do not run it before.

Design: tasks/green-pipette-primary-mentor-design-2026-12-28.md
```

Then `git push`.

### D. Wait for Vercel, then run migration

In Supabase SQL editor, paste the contents of
`supabase/migrations/2026-12-28_leaderboard_split_mode_drop.sql` and run it.

Confirm with:
```sql
SELECT column_name FROM information_schema.columns WHERE table_name = 'leaderboard_config';
```
Expected: `split_mode` not in the result.

---

## Data fixes Aimee needs to do manually in Supabase (parallel to the deploy)

### Fix 1 — Sue VandeWoude should be in MIP

Find her row:
```sql
SELECT id, full_name, email, department_id FROM faculty
WHERE full_name ILIKE '%VandeWoude%';
```

Find the MIP department id:
```sql
SELECT id, name, short_name FROM departments;
```

Then update her:
```sql
UPDATE faculty
SET department_id = (SELECT id FROM departments WHERE name ILIKE '%microbiology%' OR short_name = 'MIP')
WHERE full_name ILIKE '%VandeWoude%';
```

(Or edit in the Supabase table editor by clicking her row and picking MIP from the department_id dropdown.)

### Fix 2 — Michael Lappin should be in CS

Same pattern:
```sql
UPDATE faculty
SET department_id = (SELECT id FROM departments WHERE name ILIKE '%clinical sciences%' OR short_name = 'CS')
WHERE full_name ILIKE '%Lappin%';
```

### After the data fixes

Hard-refresh `/leaderboard` and `/admin/leaderboard` (Supabase reads aren't cached but Next's revalidation is — a hard refresh forces a server re-render). Needs-review count on `/admin/leaderboard` should drop from 18 to 16 (assuming both Sue and Michael each had abstracts in the needs-review bucket). The 6 remaining will be visible in the drill-down.

---

## What NOT to do (same as original plan)

- Don't restructure schemas.
- Don't backfill legacy `mentor_slot` tags (same philosophy — see what the final needs-review count is).
- Don't fix the self-upload email-required flow — separate work.
- Don't load lab certifications — separate work.
- Don't skip the smoke test.
- Don't commit without the admin drill-down (step A) implemented — the original plan's "needs-review line on public cards" is being replaced, not supplemented.

## If classifier false-positives hit again

If the executing session also gets the "appears to violate our Usage Policy" error:

1. Save a new resume doc at `tasks/green-pipette-primary-mentor-resume-v2.md` noting exactly which step you got to.
2. Specifically note any files you edited but haven't committed, and whether `npm run build` still passes.
3. Tell Aimee to switch to another model session with instructions to read both resume docs plus the plan + design.

## Task-tracking state (from the Opus session)

Completed through step 8:
- Step 0 — Pre-flight impact count (18/227 = 7.9%) ✅
- Step 1 — Rewrite credit.ts ✅
- Step 2 — Update green-pipette.ts + name-match ✅
- Step 3 — Update dept-turnout.ts ✅
- Step 4 — Remove split_mode from config.ts ✅
- Step 5 — Remove split_mode from admin pages ✅
- Step 6 — Needs-review copy (will be redone per scope change) ⚠️ redo
- Step 7 — Create migration file ✅
- Step 8 — Build passes ✅

Remaining:
- Step 9 — Smoke test ⏳ partial (uncovered scope change)
- NEW: Scope change A1–A4 above
- NEW: Re-run smoke test (step B)
- Step 10 — Commit + push
- Step 11 — Run migration in Supabase (after Vercel deploys)
- Step 12 — Verify prod
- NEW: Aimee fixes 2 faculty rows (parallel to migration)
- NEW: Aimee reviews the remaining 6 abstracts and fixes if possible
