# Author-wipe fix — switch to diff-based save

**Date:** 2026-12-28
**Target branch:** `main` (direct push, no PR — small user base, easier rollback by revert)
**Prereqs:** working tree clean, `main` at `f3385f5` or later
**No Supabase migrations needed.** Code-only change.

---

## For the human reader (TL;DR)

The "mentors/presenter/coauthors disappearing" bug has been patched three
times and keeps coming back because the save path does **DELETE all author
rows + INSERT whatever the form sends**. If *any* row silently drops from
the form state between load and save — for any reason — that row is
wiped from the database with no abort.

This change replaces the wipe-and-rewrite with a **diff-based save**:
each author row carries its database `id` the whole way through. On save,
the server compares the incoming list against what's in the database:

- Rows the user **kept** (ids match) → UPDATE
- Rows the user **explicitly removed** (new `removed_author_ids` list) → DELETE
- Rows that are in the DB but in **neither** list → **silent drop, abort**
  with a clear "reload and try again" message, instead of wiping

After this ships, the only way author rows disappear is if the user
explicitly asks. The safety net is now row-aware, not presenter-only.

---

## For the executing agent

You are implementing a bug fix in a Next.js 16 + Supabase app. The user
reports that mentor edits to a trainee's abstract are wiping presenter
name/email, mentor rows, and coauthors from the database. Three past
fixes (RLS policy split, presenter-only safety net, picker input
guards) have all shipped but the bug persists. The remaining fragility
is in `persistSubmission` in `src/app/(app)/submit/actions.ts`, which
still does a wholesale DELETE+INSERT on `submission_authors`.

**Your job:** replace that wholesale write with a diff-based write that
carries each author's DB id end-to-end and aborts on any silent row
drop.

**Do not** restructure the two-table schema (`submissions` +
`submission_authors`). The user asked about that, but the lead
engineer confirmed the structure is fine — the bug is in the save
logic, not the schema. No migrations needed for this fix.

### Context you'll want to have loaded

Before writing code, read these files in full:

- `src/app/(app)/submit/actions.ts` — the server action with the save path
- `src/app/(app)/submit/submit-form.tsx` — the client form (large, ~1750
  lines; focus on `deserialize`, `serializeAuthors`, `FormState`, and the
  `useState`/handler region around line 600–810)
- `src/app/(app)/submit/submit-authors.tsx` — `CvmbsMentorSlot` (mentor
  slots), `CoauthorList` (dynamic coauthors), `FacultyPicker`
- `src/app/(app)/submit/page.tsx` — loads initial author rows from
  Supabase and passes them as props

The relevant table shape is in `supabase/schema.sql` around line 188
(`CREATE TABLE submission_authors`) — note that `id UUID` is the
primary key with a default of `gen_random_uuid()`, so existing rows
already have ids we can reference.

RLS on this table was fixed Dec 18 (migration
`2026-12-18_submission_authors_select_rls_fix.sql`) and verified live
via `pg_policy` on Dec 28. Four separate policies exist: `_select`,
`_insert`, `_update`, `_delete`. Our UPDATE path is covered by
`_update`; our DELETE by `_delete`; our INSERT by `_insert`. All three
require `current_user_can_access_submission` AND the status gate
(draft/submitted unless admin/committee). No RLS changes needed.

---

## Design

### Types

Add an optional `id?: string | null` to `AuthorInput` for round-trip
tracking. Rows loaded from the DB carry their id; new rows added in the
form carry null.

Add `removed_author_ids: string[]` to `SubmissionInput`. This is the
client's explicit declaration of "rows the user asked to remove" —
populated when the user clicks X on a coauthor or clears a mentor slot
that had a loaded id.

### FormState (client)

Each slot/row that can carry a loaded id gets an `id: string | null`
field:

- `PresenterFields` → add `id: string | null`
- `MentorCvmbsState` (in `submit-authors.tsx`) → add `id: string | null`
- `CoauthorState` (in `submit-authors.tsx`) → add `id: string | null`

`FormState` itself also gets `removed_author_ids: string[]` so the
form can accumulate removals across edits before save.

### Client-side removal tracking

**Coauthor removal (explicit):** When the user clicks the X button in
`CoauthorList.remove(idx)`, if the removed row has an id, call a new
`onRemoveId(id)` prop that appends it to `FormState.removed_author_ids`,
then filter the row out of the list as before.

**Mentor slot clearing (implicit):** Mentors don't have an X button —
"removing" a mentor means clearing all fields in the slot. We detect
this at serialize time: if a mentor slot was loaded with an id AND the
slot now has no name AND no faculty_id, push that id to the removal
list and don't emit an author row for that slot.

**Presenter:** Presenter is always required on submit/finalize, so
"removing the presenter" isn't a real operation. The presenter's id
round-trips but never goes to the removal list. If somehow the
presenter is cleared on a draft save, let the server's diff check
handle it (DB will see the presenter's id missing from both kept and
removed → abort).

### serializeAuthors

Output each pushed `AuthorInput` with its `id` set from state (null for
new rows). Return both the authors array AND the computed
`removed_author_ids` so the caller can bundle them into
`SubmissionInput`.

### Server (persistSubmission)

Replace the current author section (actions.ts lines ~337–406) with:

```typescript
// 1. Fetch existing author rows from DB (id only is enough here).
const { data: existingAuthors, error: exErr } = await supabase
  .from('submission_authors')
  .select('id, is_presenter')
  .eq('submission_id', submissionId)

if (exErr) throw new Error(exErr.message)

const existingIds = new Set(
  (existingAuthors ?? []).map((r) => r.id as string)
)

// 2. Partition incoming rows by whether they carry an existing id.
const kept = input.authors.filter((a) => a.id)
const inserts = input.authors.filter((a) => !a.id)
const keptIds = new Set(kept.map((a) => a.id as string))
const declaredRemoved = new Set(input.removed_author_ids ?? [])

// 3. Guard against contradictory client signals.
for (const id of keptIds) {
  if (declaredRemoved.has(id)) {
    throw new Error(
      'Save aborted: an author row is marked both kept and removed in the same save. Reload this page and try again.'
    )
  }
}

// 4. Guard against stale kept ids — client wants to update a row that no
//    longer exists. Someone else deleted it. (The submission-level
//    updated_at concurrency check should have fired first, but defend here too.)
for (const id of keptIds) {
  if (!existingIds.has(id)) {
    throw new Error(
      'Save aborted: this abstract was edited by someone else while you had it open. Reload to see the latest version.'
    )
  }
}

// 5. The core safety net — every existing row must be in one of the
//    two buckets. If an existing id is in neither, the client silently
//    dropped it from form state. Abort rather than wipe.
const unaccounted: string[] = []
for (const id of existingIds) {
  if (!keptIds.has(id) && !declaredRemoved.has(id)) {
    unaccounted.push(id)
  }
}
if (unaccounted.length > 0) {
  throw new Error(
    `Save aborted: ${unaccounted.length} author row(s) would be silently deleted. ` +
      'This usually means the form is out of sync with the database. ' +
      'Reload this page and try again. If the problem persists, contact the Research Day admin.'
  )
}

// 6. Apply the diff. Order: DELETE removed, UPDATE kept, INSERT new.
if (declaredRemoved.size > 0) {
  const { error: delErr } = await supabase
    .from('submission_authors')
    .delete()
    .in('id', Array.from(declaredRemoved))
    .eq('submission_id', submissionId) // defense-in-depth
  if (delErr) throw new Error(delErr.message)
}

for (const row of kept) {
  const { error: updErr } = await supabase
    .from('submission_authors')
    .update({
      position: row.position,
      profile_id: row.profile_id,
      faculty_id: row.faculty_id,
      display_name: row.display_name,
      email: row.email,
      department_id: row.department_id,
      affiliation: row.affiliation,
      is_presenter: row.is_presenter,
      is_mentor: row.is_mentor,
      mentor_slot: row.mentor_slot,
    })
    .eq('id', row.id as string)
    .eq('submission_id', submissionId) // defense-in-depth
  if (updErr) throw new Error(updErr.message)
}

if (inserts.length > 0) {
  const { error: insErr } = await supabase.from('submission_authors').insert(
    inserts.map((row) => ({
      submission_id: submissionId,
      position: row.position,
      profile_id: row.profile_id,
      faculty_id: row.faculty_id,
      display_name: row.display_name,
      email: row.email,
      department_id: row.department_id,
      affiliation: row.affiliation,
      is_presenter: row.is_presenter,
      is_mentor: row.is_mentor,
      mentor_slot: row.mentor_slot,
    }))
  )
  if (insErr) throw new Error(insErr.message)
}
```

This replaces the existing presenter-only safety net at lines 377–392 AND
the delete+insert at lines 394–406.

### Backward compatibility at deploy

On deploy, old clients (users with a tab open from before deploy) will
send saves with no `id` on any author row and `removed_author_ids = []`
(or undefined). The server will see every existing row as "unaccounted"
and abort with the clear "form is out of sync" message. The user
reloads, picks up the new client, and continues. This is acceptable —
small user base, mentors are the active editors, and the alternative
(silent wipe) is what we're trying to prevent.

**Do not** add a backwards-compat shim that falls back to the old
behavior when `id` is missing. That would preserve the bug.

---

## Step-by-step implementation

Work through these in order. Each step is a single file (or a small
related group) so you can verify as you go.

### Step 1 — Update types in `actions.ts`

In `src/app/(app)/submit/actions.ts`:

1. Add optional `id` to `AuthorInput`:
   ```typescript
   export type AuthorInput = {
     // NEW: database id for this row, null for rows added in the form.
     // Enables diff-based save — the server compares this against the
     // existing DB row ids to distinguish kept vs. intentionally removed
     // vs. silently dropped.
     id?: string | null
     position: number
     // ...rest unchanged
   }
   ```

2. Add `removed_author_ids` to `SubmissionInput`:
   ```typescript
   export type SubmissionInput = {
     // ...existing fields
     authors: AuthorInput[]
     // NEW: ids the user explicitly asked to remove (via the coauthor X
     // button or by clearing a mentor slot that had a loaded id). The
     // server uses this to distinguish intentional deletes from silent
     // drops. Empty array = no removals.
     removed_author_ids: string[]
   }
   ```

### Step 2 — Replace the author save block in `persistSubmission`

Still in `src/app/(app)/submit/actions.ts`:

Replace lines ~337–406 (from the comment "Author rows: mentors +
presenters…" through the end of the DELETE/INSERT pair) with the
diff-based block in the Design section above.

Delete the `validAuthors` filter, the `existingAuthors` presenter-only
check, the old empty-list silent skip, and the old DELETE+INSERT.

Keep everything above line 337 (the main patch build, the updated_at
concurrency check, the `return nextUpdatedAt`) intact.

Also: the comment block at lines ~337–352 is now outdated — rewrite it
to describe the new diff-based approach. Keep it short (5–10 lines);
the full explanation lives in `tasks/author-wipe-diff-based-save-2026-12-28.md`.

### Step 3 — Update the client's data shapes

In `src/app/(app)/submit/submit-authors.tsx`:

1. Add `id: string | null` to `CoauthorState`:
   ```typescript
   export type CoauthorState = {
     id: string | null  // NEW — DB id if loaded from existing row
     key: string
     name: string
     department_id: string | null
     affiliation: string
     email: string
   }
   ```

2. Add `id: string | null` to `MentorCvmbsState`:
   ```typescript
   export type MentorCvmbsState = {
     id: string | null  // NEW — DB id if loaded from existing row
     mode: 'picker' | 'not_listed'
     // ...rest unchanged
   }
   ```

3. In `CoauthorList`:
   - Change the signature to accept `onRemoveId?: (id: string) => void`
   - In the `remove(idx)` handler, capture the row BEFORE filtering:
     ```typescript
     const remove = (idx: number) => {
       const row = value[idx]
       if (row.id) onRemoveId?.(row.id)
       onChange(value.filter((_, i) => i !== idx))
     }
     ```
   - Update `add()` so new rows initialize with `id: null`:
     ```typescript
     const add = () =>
       onChange([
         ...value,
         {
           id: null,  // NEW
           key: `co-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
           // ...rest unchanged
         },
       ])
     ```

4. In `CvmbsMentorSlot`: no behavior change needed here. The id
   round-trips through the parent FormState via the existing
   `onChange(patch)` prop. Mode toggles and name clears don't touch
   `id`.

### Step 4 — Update `FormState`, deserialize, serialize

In `src/app/(app)/submit/submit-form.tsx`:

1. Add `id` to `PresenterFields`:
   ```typescript
   type PresenterFields = {
     id: string | null  // NEW
     name: string
     email: string
     profile_id: string | null
     faculty_id: string | null
   }
   ```

2. Add `removed_author_ids` to `FormState`:
   ```typescript
   type FormState = {
     // ...existing fields
     byline: string
     // NEW — ids of author rows the user explicitly asked to remove,
     // accumulated across edits until save. Coauthor X button appends;
     // mentor slot clearing is detected at serialize time.
     removed_author_ids: string[]
   }
   ```

3. In `deserialize()`:
   - Pass `presenterRow?.id ?? null` to `presenter.id`
   - Pass `cvmbs1Row?.id ?? null` to `mentor_cvmbs_1.id` (same for cvmbs_2)
   - Pass `externalRow?.id ?? null` to `mentor_3.id` via `loadMentor3()` —
     update `loadMentor3` to accept `id: row?.id ?? null`
   - For coauthors: include `id: c.id ?? null` in the mapped object
   - Initialize `removed_author_ids: []`

4. In `loadMentor3(row: AuthorInput | null)`:
   - The `null` row branch returns `{ id: null, mode: 'picker', ... }`
   - Each return path adds `id: row.id ?? null`

5. In `serializeAuthors(state: FormState)`:
   - Change the return type to:
     ```typescript
     function serializeAuthors(state: FormState): {
       authors: AuthorInput[]
       removedIds: string[]
     }
     ```
   - Accumulate `removedIds` by cloning `state.removed_author_ids` into
     a new array.
   - For presenter: include `id: state.presenter.id` in the pushed row.
     Also: if `state.presenter.id` is set AND `!state.presenter.name.trim()`,
     push the id to `removedIds` and skip the push.
   - For coauthors: include `id: c.id`. A coauthor with empty name AND
     no id is silently dropped (new empty row user typed into and
     abandoned); a coauthor with empty name AND an id has already been
     removed via the X button handler, so this case shouldn't appear
     here — but defensive: if it does, push the id to `removedIds`.
   - For mentors: in each slot, if `slot.id` is set AND NOT (hasName ||
     hasFaculty), push `slot.id` to `removedIds` and skip the push. If
     the slot IS being emitted, include `id: slot.id`.
   - Return `{ authors, removedIds }`.

6. In `toSubmissionInput(s: FormState)`:
   - Replace `authors: serializeAuthors(s)` with:
     ```typescript
     const { authors, removedIds } = serializeAuthors(s)
     return {
       // ...existing fields
       authors,
       removed_author_ids: removedIds,
     }
     ```

### Step 5 — Wire the coauthor removal callback

Still in `submit-form.tsx`, wherever `<CoauthorList>` is rendered, add
the `onRemoveId` prop:

```tsx
<CoauthorList
  value={state.coauthors}
  onChange={(coauthors) => patch({ coauthors })}
  onRemoveId={(id) =>
    patch({ removed_author_ids: [...state.removed_author_ids, id] })
  }
  departments={props.departments}
  disabled={disabled}
/>
```

Grep for `<CoauthorList` to find all call sites (there should be one,
in the Authors section of the form).

### Step 6 — Thread the loaded id through `page.tsx`

In `src/app/(app)/submit/page.tsx` around line 171 (the `initialAuthors`
mapping), add `id` to both the type assertion and the mapped object:

```typescript
.map((row) => row as {
  id: string  // NEW
  position: number
  // ...rest
})
.sort((a, b) => a.position - b.position)
.map((a) => ({
  id: a.id,  // NEW
  position: a.position,
  // ...rest
}))
```

Then check if `initial: SubmissionInput` (line ~198) needs the
`removed_author_ids: []` field added — add it:

```typescript
const initial: SubmissionInput = {
  // ...existing fields
  authors: initialAuthors,
  removed_author_ids: [],  // NEW — fresh load, nothing removed yet
}
```

### Step 7 — Check for other callers

Grep the repo for `SubmissionInput` and `AuthorInput` type usage to
catch anywhere else that constructs these objects:

```bash
grep -rn "SubmissionInput\|AuthorInput" src/
```

Expected hits beyond the submit page:
- `src/app/(app)/admin/abstracts/[id]/page.tsx` — the admin edit view
  also loads authors and renders `<SubmitForm>`. Apply the same
  `page.tsx` changes there: thread `id` through the mapped author
  rows and initialize `removed_author_ids: []`.

Any other location that builds a `SubmissionInput` needs
`removed_author_ids: []` added to satisfy the type.

### Step 8 — Smoke test locally

Start `npm run dev` and test these flows end-to-end in a browser:

1. **Open an existing abstract that has presenter + mentors + coauthors**,
   edit the title only, click Save Draft. Verify in Supabase table
   editor that all author rows are still present and unchanged.
2. **Add a new coauthor** to an abstract, save. Verify the new row
   lands in Supabase with a fresh id and the existing rows are untouched.
3. **Remove a coauthor via the X button**, save. Verify ONLY that row
   is deleted in Supabase.
4. **Clear a Mentor 2 slot** (blank the name), save. Verify ONLY that
   mentor row is deleted.
5. **Open the same abstract in two browser tabs**, edit in tab A and
   save, then edit in tab B and save. Tab B should get the "someone
   else edited this" stale modal (existing concurrency check); it
   should NOT silently wipe any rows.
6. **Open an abstract as a mentor** (impersonate via `/admin/dev-tools`
   or use a real mentor login), edit the abstract body, save. Verify
   no author rows were touched.

If any of these fail, do NOT ship. Report back with what you saw.

### Step 9 — Verify type check and lint pass

```bash
npm run build
```

If there are errors, fix them before committing. Pre-existing
`Date.now()` lint warnings in `page.tsx:149` and `submit-form.tsx`
inside `StatusHeader` are known and NOT in scope — leave them alone.

### Step 10 — Commit and push

Commit message:

```
Fix: diff-based author save prevents silent row wipes

Replace the wholesale DELETE+INSERT on submission_authors with a
diff-based save that carries each row's DB id end-to-end. The server
now aborts if any existing row is in neither the kept list nor the
new removed_author_ids list, instead of silently wiping it.

Root cause of the recurring "mentors/coauthors disappearing after
mentor edits" bug — presenter-only safety net wasn't enough; any
silent drop in form state on round-trip wiped the row. Three past
patches (RLS split, picker input guards, empty-list skip) each closed
one path but left others open. This change removes the fragility at
the save layer entirely.

No migration — uses the existing submission_authors.id primary key.

Co-Authored-By: Claude Sonnet <noreply@anthropic.com>
```

(Adjust the co-author line to match the actual model you're using.)

Push to origin/main. Vercel auto-deploys.

---

## Verification after deploy

Ask the user to:

1. Open an abstract that had the bug (one Aimee re-entered data on
   recently — check `tasks/mentor-access-handoff-2026-12-14.md` for
   examples).
2. Have the submitter AND a mentor each open the same abstract.
3. Mentor edits the abstract body, saves. Check Supabase — all authors
   still present.
4. Submitter edits the preferred format, saves. Check — all authors
   still present.
5. Over the next 24–48 hours, monitor for any "Save aborted…" errors
   in the submit form. A couple right after deploy are expected (old
   clients from open tabs). Sustained aborts mean there's still a
   round-trip bug we haven't caught — report back with the exact text.

## What NOT to do

- Do not add a schema migration. All needed infrastructure (ids as
  primary key) already exists.
- Do not restructure `submission_authors` into one-row-per-submission
  JSON. The user asked about this; the lead engineer vetoed it.
- Do not add a backwards-compat shim that falls back to wipe-and-rewrite
  when `id` is missing from incoming authors. That preserves the bug.
- Do not remove the submission-level `updated_at` concurrency check at
  line ~317–334. That handles a different race (two editors on the
  parent submission row) and is still needed.
- Do not touch the `admin/names` canonicalization path. It modifies
  `submission_authors.display_name` directly via its own server action
  and is out of scope here.
