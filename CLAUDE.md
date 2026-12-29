# CVMBS Research Day Platform

A unified conference management platform for Colorado State University's College of Veterinary Medicine and Biomedical Sciences Research Day.

**Target Event:** Research Day 2027 (V1 was used for 2026, which concluded successfully)

---

## Progress & Next Steps

### ▶️ Resume HERE — Dec 29, 2026 (author-save unique-key fix + Finalize for presenters)

- **Author-save unique-key fix** (`f2ef4e3`). Adding a coauthor shifts mentor
  positions up (e.g. cvmbs_2: 3 → 4); the diff-based save's single-pass UPDATE
  hit `UNIQUE (submission_id, position)` and 500'd in prod. Fixed with a
  two-phase update: park kept rows at negative positions first, then set
  final positions. Any future change to `submission_authors` position math
  must preserve this pattern.
- **Finalize re-enabled for presenters/mentors** (`14c36b6`). Gated on
  `status === 'submitted'` to preserve the Draft → Submit → Finalize staircase
  (presenters got confused seeing Finalize on drafts last cycle). Admins
  unchanged — see Finalize at any status.

Prior arcs → `docs/session-history.md`.

**Still open:**
- `Date.now()` lint warnings at `src/app/(app)/submit/page.tsx:149` and
  `src/app/(app)/submit/submit-form.tsx:1434`. Fix on next touch.
- PR #4 (Dependabot sanitize-html) — close with `@dependabot close`.

---

## Architectural Patterns

### Mentor access — five RLS paths

`current_user_can_access_submission()` grants access via:
1. **Admin role** — always.
2. **Submitter** — `submissions.submitter_id = auth.uid()`.
3. **profile_id on author row** — `submission_authors.profile_id = auth.uid()`.
4. **Email match on author row** — `LOWER(sa.email) = LOWER(profiles.email)`.
5. **Faculty link** — `submission_authors.faculty_id` → `faculty.profile_id = auth.uid()`.

**Critical rules — do not break these:**
- `handle_new_user` MUST stamp `faculty.profile_id` when signup email matches a
  faculty row. Without this every CVMBS-faculty mentor loses access.
- Picker-mode mentors who typed without clicking a suggestion produce NULL
  `faculty_id` rows — form must block submitting without a clicked suggestion.
- Not-listed mentors MUST supply an email (only path 4 for non-faculty mentors).
- **Only the submitter, mentors and admin/committee can rewrite `submission_authors`.**
  Enforced in `persistSubmission`. Do not remove this gate — the UI lock alone
  isn't sufficient.

See `tasks/mentor-access-handoff-2026-12-14.md` for full story + 2027 design notes.

### Rich text (TipTap + sanitize-html)

Source of truth: `src/lib/rich-text.ts`. Editor: `src/components/rich-text-editor.tsx`. View: `src/components/rich-text-view.tsx`.

**Do NOT use `isomorphic-dompurify` on Vercel** — its Node build breaks the
Vercel serverless runtime with `ERR_REQUIRE_ESM`. Use `sanitize-html` only.

Allowed tags: `<p> <br> <strong> <em> <sup> <sub>`. Storage is plain TEXT in Postgres (holds sanitized HTML). Search/filter always uses `richTextToPlainText(html)`.

### Storage — cert PDFs

Source of truth: `supabase/migrations/2026-09-29_certifications_bucket.sql` + `src/lib/storage.ts`.
Bucket: public=true, 10 MB, PDF/PNG/JPEG. Path convention enforced by app code, not RLS: `ambassadors/{profile_id}/{ts}-{name}` or `labs/{faculty_id}/{ts}-{name}`.

---

## Reference

- **Session history (all previous sprints):** `docs/session-history.md`
- **Migration history (all 35 applied migrations):** `docs/migration-history.md`
- **Current leaderboard task:** `tasks/green-pipette-primary-mentor-resume.md`
- **Mentor access handoff:** `tasks/mentor-access-handoff-2026-12-14.md`

---

## Project Config

**Supabase:**
- Project: CVMBS-Research-Day (`nsdiwpykofypspebywki`)
- Dashboard: https://supabase.com/dashboard/project/nsdiwpykofypspebywki
- Env vars: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` + `researchday_secret_key`

**Repo:** https://github.com/aimeeoke/cvmbs-research-day  
**Deploy:** Vercel project `cvmbs-research-day` → researchday.vercel.app  
**Stack:** Next.js (App Router) · TypeScript · Tailwind + shadcn/ui · Supabase · Vercel

**To re-open submissions next cycle:** flip `NEW_SUBMISSIONS_ENABLED` in `src/lib/submissions-config.ts` from `false` to `true`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
