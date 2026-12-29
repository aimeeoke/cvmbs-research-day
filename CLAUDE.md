# CVMBS Research Day Platform

A unified conference management platform for Colorado State University's College of Veterinary Medicine and Biomedical Sciences Research Day.

**Target Event:** Research Day 2027 (V1 was used for 2026, which concluded successfully)

---

## Progress & Next Steps

### ▶️ Resume HERE — Dec 28, 2026 (badge stickers + scheduling tally + poster-number bulk load + dependabot sweep)

Four-day arc (Dec 25 → 28). Working tree has uncommitted leaderboard changes (green-pipette primary-mentor work in progress — see `tasks/green-pipette-primary-mentor-resume.md`).

**Shipped in Dec 25–28 arc:**

1. **Badge sticker tooling — three surfaces** (`9e71146`, `c264d54`, `7b7c8d5`).
   - New shared helper `src/lib/leaderboard/abstract-effective-achievements.ts`
     computes `(per-abstract compute + attendance - overrides)` in one place.
     Green Ambassador is intentionally NOT here — it's a per-author cert
     cross-reference handled only by `presenter-achievements.ts`.
   - `/admin/badges` — top "Stickers to order" card grouped by family, plus a
     compact two-column alphabetical presenter table (Presenter linked, Status
     pill). **Do not add columns back — user explicitly asked for two columns.**
   - `/admin/badges/[id]` — top "Stickers earned" chip row; keyword-hit panels
     and grant/revoke buttons below unchanged.
   - `/submit?id=...` — "Stickers earned" section below Presentation details.
     Conditional prop — only shown when passed, so admin abstract review doesn't
     show an empty section.

2. **Scheduling per-session tally** (`341941e`). `/admin/scheduling` top replaced
   with per-session grid grouped by time block. Amber callouts for unassigned
   abstracts. Legacy free-text session values surface in an amber footer.

3. **Bulk poster-number import** (`1cd3bd7`). `scripts/load-poster-numbers.mjs`
   reads `docs/poster_numbers.csv` → `supabase/migrations/2026-12-27_load_poster_numbers.sql`.
   194 of 195 landed; Lily Stevens #144 skipped (Excel sci-notation on numeric
   hex ID) and entered manually. If this repeats: format the Abstract ID column
   as **Text** in Excel before export.

4. **Dependabot sweep** (`f3385f5`). `npm audit fix` — lockfile-only, no
   `package.json` changes. `npm audit` now reports 0. PR #4 (Dependabot
   sanitize-html) is now redundant — close with `@dependabot close`.

**Still open:**
- Pre-existing `Date.now()` lint warnings at `src/app/(app)/submit/page.tsx:149`
  and `src/app/(app)/submit/submit-form.tsx:1434`. Fix: wrap in `useMemo` or
  move to a server-side computed prop when either file is next touched.
- PR #4 (Dependabot sanitize-html) should be closed.
- Green-pipette primary-mentor work is in progress — see `tasks/green-pipette-primary-mentor-resume.md`.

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
- **Only the submitter and admin/committee can rewrite `submission_authors`.**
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
