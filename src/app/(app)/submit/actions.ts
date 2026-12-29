'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { richTextIsEmpty, sanitizeRichTextHtml } from '@/lib/rich-text'
import type {
  PreferredPresentationType,
  SessionPreference,
  SubmissionStatus,
} from '@/lib/types/database'

export type AuthorRole = 'author' | 'presenter' | 'mentor'

export type MentorSlot = 'cvmbs_1' | 'cvmbs_2' | 'external'

export type AuthorInput = {
  // DB id for this row. Null for rows the user added in the form (not yet
  // saved). Populated from submission_authors.id on load — enables the
  // diff-based save (Dec 28 fix) so the server can distinguish kept rows,
  // intentionally-removed rows, and silent drops.
  id?: string | null
  position: number
  profile_id: string | null
  faculty_id: string | null
  display_name: string | null
  email: string | null
  // Per-author affiliation (added Sep 29, 2026). Either a CVMBS department UUID,
  // or free text for a CVMBS-adjacent program / external institution. Used for
  // Green Labs Ambassador point attribution and same-name disambiguation.
  // Presenter row leaves both null — presenter dept lives on the parent
  // submission row.
  department_id: string | null
  affiliation: string | null
  is_presenter: boolean
  is_mentor: boolean
  // Which mentor slot this row belongs to. Only set on is_mentor rows; null for
  // presenters/coauthors. Added 2026-10-16 to disambiguate Faculty Mentor 2 (now
  // allowed to be non-CSU) from the Other Mentor slot — the two had become
  // structurally identical in the DB. See the mentor_slot migration.
  mentor_slot: MentorSlot | null
}

export type SubmissionInput = {
  title: string
  abstract: string
  classification: string | null
  department_id: string | null
  program: string | null
  research_type: string | null
  research_stage: string | null
  funding: string | null
  affiliations: string[]
  preferred_presentation_type: PreferredPresentationType | null
  session_preference: SessionPreference | null
  previously_presented: boolean | null
  previous_format: 'Oral' | 'Poster' | null
  // 0 = First-Timer · 1-3 = exact count · 4 = four or more.
  // Added 2026-10-12 for the Research Day 2027 Leaderboard (First-Timer /
  // Veteran badges). Legacy drafts have NULL.
  presenter_previous_rd_count: number | null
  // Free-text byline. The submitter owns the printed-directory order. Null
  // on legacy rows; UI falls back to computing a suggestion from authors.
  byline: string | null
  authors: AuthorInput[]
  // DB ids of author rows the user explicitly removed (coauthor X button, or
  // clearing a mentor slot that had a loaded id). The server uses this list to
  // distinguish intentional deletes from silent drops — if an existing id
  // appears in neither `authors` (by id) nor here, the save is aborted.
  removed_author_ids: string[]
}

async function requireUser() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/abstracts')
  return { supabase, user }
}

async function getActiveEvent(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('is_active', true)
    .maybeSingle()
  if (error) throw new Error(`Could not load active event: ${error.message}`)
  if (!data) throw new Error('No active event configured.')
  return data
}

export type SubmitterRole = 'presenter' | 'submitter' | 'mentor'

/**
 * Creates a fresh draft submission owned by the current user and returns its id.
 * Called from the Abstract Portal "New submission" button after the user picks
 * their role on the abstract. If they said they're the presenter or mentor, we
 * seed a matching author row with their profile info so the form starts pre-
 * filled. "submitter" means they're a proxy — we don't insert them anywhere.
 */
export async function createDraftSubmission(
  role: SubmitterRole = 'submitter'
): Promise<string> {
  const { supabase, user } = await requireUser()
  const event = await getActiveEvent(supabase)

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, first_name, last_name, email')
    .eq('id', user.id)
    .maybeSingle()

  const displayName =
    profile?.full_name?.trim() ||
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    null

  // Supply the id client-side so the INSERT doesn't need RETURNING. Chaining
  // `.select()` on an insert makes PostgREST do INSERT ... RETURNING, which in
  // turn makes the SELECT policy's SECURITY DEFINER STABLE helper evaluate
  // against a pre-INSERT snapshot. The function can't see the row we're about
  // to return, so PostgREST surfaces that as "new row violates RLS" — even
  // though both the INSERT WITH CHECK and a plain SELECT would succeed.
  const newId = crypto.randomUUID()

  const { error: insErr } = await supabase.from('submissions').insert({
    id: newId,
    event_id: event.id,
    submitter_id: user.id,
    status: 'draft',
  })
  if (insErr) throw new Error(insErr.message)

  if (role === 'presenter' || role === 'mentor') {
    const { error: seedErr } = await supabase.from('submission_authors').insert({
      submission_id: newId,
      position: 1,
      profile_id: user.id,
      display_name: displayName,
      email: (profile?.email ?? user.email ?? null)?.toLowerCase() ?? null,
      is_presenter: role === 'presenter',
      is_mentor: role === 'mentor',
    })
    if (seedErr) throw new Error(seedErr.message)
  }

  return newId
}

async function persistSubmission(
  submissionId: string,
  input: SubmissionInput,
  nextStatus: SubmissionStatus | null,
  clientUpdatedAt: string
): Promise<string> {
  const { supabase, user } = await requireUser()

  // Load the submission for status invariants. Access is enforced by RLS —
  // if the user is not the submitter, presenter, mentor, or admin, this
  // returns null.
  const { data: current, error: loadErr } = await supabase
    .from('submissions')
    .select('id, status, event_id')
    .eq('id', submissionId)
    .maybeSingle()

  if (loadErr) throw new Error(loadErr.message)
  if (!current) throw new Error('Submission not found or you do not have access.')

  // Admins can edit any submission regardless of status (used for /admin/abstracts
  // fix-ups). Everyone else is locked out of finalized/withdrawn rows.
  const { data: roleRows } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
  // Admins AND committee members bypass the finalized/withdrawn lock —
  // both roles need to be able to fix data on locked submissions during
  // review. Role requests remain admin-only elsewhere.
  const hasAdminAccess = (roleRows ?? []).some(
    (r) => r.role === 'admin' || r.role === 'committee_member'
  )

  if (
    !hasAdminAccess &&
    (current.status === 'finalized' || current.status === 'withdrawn')
  ) {
    throw new Error('This submission is locked and can no longer be edited.')
  }

  // Server-side mirror of the client validate() in submit-form.tsx. The
  // client already checks these, but a stale form, back/forward navigation,
  // or anyone poking the server action directly can slip blanks through
  // without this. Pre-Nov 2026 the server only enforced presenter-identity
  // + one-per-presenter, which is how we ended up with submitted rows
  // missing required fields.
  if (nextStatus === 'submitted' || nextStatus === 'finalized') {
    if (richTextIsEmpty(input.title)) {
      throw new Error('Add a title before submitting.')
    }
    if (richTextIsEmpty(input.abstract)) {
      throw new Error('Add the abstract body before submitting.')
    }
    if (!input.department_id && !input.program?.trim()) {
      throw new Error(
        'Pick a Department or enter a Program in the Presenter section.'
      )
    }

    const presenter = input.authors.find((a) => a.is_presenter)
    if (!presenter) {
      throw new Error('Mark one author as the Presenter before submitting.')
    }
    if (!presenter.display_name?.trim()) {
      throw new Error('Presenter name is required.')
    }
    const presenterEmail = presenter.email?.trim().toLowerCase()
    if (!presenterEmail) {
      throw new Error(
        'The Presenter must have an email address before you can submit.'
      )
    }

    const hasMentor = input.authors.some(
      (a) => a.is_mentor && a.display_name?.trim()
    )
    if (!hasMentor) {
      throw new Error(
        'Add at least one mentor (Faculty Mentor 1, Faculty Mentor 2, or Other Mentor).'
      )
    }

    if (!input.research_type) {
      throw new Error(
        'Pick a research type (Foundational / Translational / Veterinary Clinical / Social Sciences-Pedagogy).'
      )
    }
    if (!input.research_stage) {
      throw new Error('Pick a research stage (Early or Advanced).')
    }
    if (!input.preferred_presentation_type) {
      throw new Error(
        'Pick a preferred presentation type (Oral only / Prefer oral / Poster only / No preference).'
      )
    }
    if (
      input.presenter_previous_rd_count === null ||
      input.presenter_previous_rd_count === undefined
    ) {
      throw new Error(
        'Pick how many previous CVMBS Research Days the presenter has attended.'
      )
    }

    const { data: conflicts, error: dupErr } = await supabase
      .from('submission_authors')
      .select('submission_id, submissions!inner(id, status, event_id)')
      .eq('is_presenter', true)
      .ilike('email', presenterEmail)

    if (dupErr) throw new Error(dupErr.message)

    const otherActive = (conflicts ?? []).filter((row) => {
      const s = (row as unknown as { submissions: { id: string; status: string; event_id: string } })
        .submissions
      return (
        s &&
        s.event_id === current.event_id &&
        s.id !== submissionId &&
        (s.status === 'submitted' || s.status === 'finalized')
      )
    })

    if (otherActive.length > 0) {
      throw new Error(
        'This presenter already has a submitted abstract for this event. ' +
          'Presenters can only present a single time — only the first submitted abstract will be accepted. ' +
          'If this is a mistake, contact the Research Day admin.'
      )
    }
  }

  const now = new Date().toISOString()
  // Rich text fields are sanitized on write too, not just on render. Belt-and-
  // suspenders — the editor already enforces the schema, but a caller could
  // POST arbitrary HTML into the server action.
  const bylineTrimmed = input.byline?.trim() ?? ''
  const patch: Record<string, unknown> = {
    title: sanitizeRichTextHtml(input.title),
    abstract: sanitizeRichTextHtml(input.abstract),
    classification: input.classification,
    department_id: input.department_id,
    program: input.program,
    research_type: input.research_type,
    research_stage: input.research_stage,
    funding: input.funding,
    affiliations: input.affiliations,
    byline: bylineTrimmed === '' ? null : bylineTrimmed,
    preferred_presentation_type: input.preferred_presentation_type,
    session_preference: input.session_preference,
    // The form only asks for the count; the boolean is derived here so the
    // existing oral-session prioritization queries (which read
    // previously_presented) keep working without a schema sweep.
    previously_presented:
      input.presenter_previous_rd_count === null
        ? input.previously_presented
        : input.presenter_previous_rd_count > 0,
    previous_format: input.previous_format,
    presenter_previous_rd_count: input.presenter_previous_rd_count,
  }

  if (nextStatus === 'submitted' && current.status !== 'submitted') {
    patch.status = 'submitted'
    patch.submitted_at = now
  } else if (nextStatus === 'finalized') {
    patch.status = 'finalized'
    patch.finalized_at = now
    if (!current.status || current.status === 'draft') patch.submitted_at = now
  }

  // Optimistic concurrency check. The `updated_at` eq-filter turns the write
  // into a compare-and-swap at the DB level — if another editor saved between
  // this user opening the form and hitting save, zero rows match and `data` is
  // null. Trigger `trg_submissions_updated_at` auto-advances `updated_at` on
  // every UPDATE, so the returned timestamp is the fresh snapshot the client
  // tracks for its next save.
  const { data: updatedRow, error: updErr } = await supabase
    .from('submissions')
    .update(patch)
    .eq('id', submissionId)
    .eq('updated_at', clientUpdatedAt)
    .select('updated_at')
    .maybeSingle()

  if (updErr) throw new Error(updErr.message)
  // SUBMISSION_STALE: prefix is a sentinel — the client (submit-form.tsx)
  // detects it via startsWith(), stashes the user's in-flight form state in
  // sessionStorage, and forces a reload. The rest of the message is fallback
  // copy for the unlikely path where the client doesn't recognize it.
  if (!updatedRow) {
    throw new Error(
      'SUBMISSION_STALE: this abstract was edited by someone else while you had it open. Reload to see the latest version.'
    )
  }
  const nextUpdatedAt = updatedRow.updated_at as string

  // Diff-based author save (Dec 28 fix). Each author row carries its DB id
  // end-to-end (load → form state → serialize → server). The server partitions
  // existing rows into "kept", "intentionally removed", or "unaccounted" — only
  // the last category triggers an abort, so silent drops never become silent wipes.
  const { data: existingAuthors, error: exErr } = await supabase
    .from('submission_authors')
    .select('id')
    .eq('submission_id', submissionId)

  if (exErr) throw new Error(exErr.message)

  const existingIds = new Set(
    (existingAuthors ?? []).map((r) => r.id as string)
  )

  // Partition incoming rows: those with an existing DB id vs. brand-new rows.
  const kept = input.authors.filter((a) => a.id)
  const inserts = input.authors.filter((a) => !a.id)
  const keptIds = new Set(kept.map((a) => a.id as string))
  const declaredRemoved = new Set(input.removed_author_ids ?? [])

  // Guard: a row cannot be both kept and removed in the same save.
  for (const id of keptIds) {
    if (declaredRemoved.has(id)) {
      throw new Error(
        'Save aborted: an author row is marked both kept and removed. Reload this page and try again.'
      )
    }
  }

  // Guard: client wants to update a row the DB no longer has — someone else
  // deleted it between page load and this save. The updated_at concurrency
  // check should have fired first; this is defense-in-depth.
  for (const id of keptIds) {
    if (!existingIds.has(id)) {
      throw new Error(
        'Save aborted: this abstract was edited by someone else while you had it open. Reload to see the latest version.'
      )
    }
  }

  // Core safety net: every existing DB row must be accounted for — either
  // present in the kept set or declared removed. If an existing id falls into
  // neither bucket, the client silently dropped a row (deserialization bug,
  // stale form, etc.). Abort rather than wipe.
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

  // Apply the diff: DELETE removed, UPDATE kept, INSERT new.
  if (declaredRemoved.size > 0) {
    const { error: delErr } = await supabase
      .from('submission_authors')
      .delete()
      .in('id', Array.from(declaredRemoved))
      .eq('submission_id', submissionId)
    if (delErr) throw new Error(delErr.message)
  }

  // Two-phase update on kept rows to avoid transient UNIQUE
  // (submission_id, position) collisions. Adding a coauthor shifts mentor
  // positions up (e.g. cvmbs_2: 3 → 4); setting cvmbs_1 to 3 while cvmbs_2
  // still sits at 3 violates the unique key. Park every kept row at a
  // disjoint negative position first, then set final positions + fields.
  for (let i = 0; i < kept.length; i++) {
    const row = kept[i]
    const { error: parkErr } = await supabase
      .from('submission_authors')
      .update({ position: -(i + 1) })
      .eq('id', row.id as string)
      .eq('submission_id', submissionId)
    if (parkErr) throw new Error(parkErr.message)
  }

  for (const row of kept) {
    const { error: updErr } = await supabase
      .from('submission_authors')
      .update({
        position: row.position,
        profile_id: row.profile_id,
        faculty_id: row.faculty_id,
        display_name: row.display_name?.trim() || null,
        email: row.email?.trim().toLowerCase() || null,
        department_id: row.department_id ?? null,
        affiliation: row.affiliation?.trim() || null,
        is_presenter: !!row.is_presenter,
        is_mentor: !!row.is_mentor,
        mentor_slot: row.is_mentor ? row.mentor_slot ?? null : null,
      })
      .eq('id', row.id as string)
      .eq('submission_id', submissionId)
    if (updErr) throw new Error(updErr.message)
  }

  if (inserts.length > 0) {
    const { error: insErr } = await supabase
      .from('submission_authors')
      .insert(
        inserts.map((row) => ({
          submission_id: submissionId,
          position: row.position,
          profile_id: row.profile_id,
          faculty_id: row.faculty_id,
          display_name: row.display_name?.trim() || null,
          email: row.email?.trim().toLowerCase() || null,
          department_id: row.department_id ?? null,
          affiliation: row.affiliation?.trim() || null,
          is_presenter: !!row.is_presenter,
          is_mentor: !!row.is_mentor,
          mentor_slot: row.is_mentor ? row.mentor_slot ?? null : null,
        }))
      )
    if (insErr) throw new Error(insErr.message)
  }

  return nextUpdatedAt
}

export async function saveDraft(
  submissionId: string,
  input: SubmissionInput,
  clientUpdatedAt: string
) {
  const updatedAt = await persistSubmission(submissionId, input, null, clientUpdatedAt)
  revalidatePath('/abstracts')
  revalidatePath(`/submit`)
  return { ok: true as const, updatedAt }
}

export async function submitDraft(
  submissionId: string,
  input: SubmissionInput,
  clientUpdatedAt: string
) {
  const updatedAt = await persistSubmission(submissionId, input, 'submitted', clientUpdatedAt)
  revalidatePath('/abstracts')
  revalidatePath(`/submit`)
  return { ok: true as const, updatedAt }
}

export async function finalizeSubmission(
  submissionId: string,
  input: SubmissionInput,
  clientUpdatedAt: string
) {
  const updatedAt = await persistSubmission(submissionId, input, 'finalized', clientUpdatedAt)
  revalidatePath('/abstracts')
  revalidatePath(`/submit`)
  return { ok: true as const, updatedAt }
}

// -------- Green Labs Ambassador cert --------
// Per-author uploads: any signed-in user can upload a cert on behalf of any
// person identified by email (their own or a coauthor's). Auto-links to the
// person's profile if there's an email match. Handles the replace-in-place
// and delete flows for unverified rows.

export type UserAmbassadorCert = {
  id: string
  source: 'csv_import' | 'user_upload' | 'admin_manual'
  storage_path: string | null
  verified_at: string | null
  valid_through: string | null
  uploaded_at: string
  uploaded_by: string | null
  email: string | null
  profile_id: string | null
}

/**
 * Record (or replace) an ambassador cert keyed by email. Used both for the
 * signed-in user uploading their own cert and for a submitter uploading on
 * behalf of a coauthor. The file is already in Storage via
 * uploadCertification() — this action just writes the metadata row.
 *
 * Semantics:
 *   * If a VERIFIED cert exists for this email → refuse; caller must ask admin.
 *   * If an UNVERIFIED user_upload exists and current user owns it → replace
 *     (delete old file, update the row).
 *   * If an UNVERIFIED user_upload exists but a different uploader made it →
 *     refuse; keeps other people from silently overwriting each other's
 *     uploads pre-verification.
 *   * Otherwise → insert a fresh row.
 *
 * profile_id gets auto-linked when the email matches an existing profile.
 */
export async function recordAmbassadorCertForEmail(args: {
  email: string
  firstName?: string | null
  lastName?: string | null
  storagePath: string
}): Promise<{ cert: UserAmbassadorCert }> {
  const { supabase, user } = await requireUser()

  const email = args.email.trim().toLowerCase()
  if (!email) throw new Error('Email is required to record a cert.')

  // Look up any existing cert for this email — kind='ambassador' is the only
  // kind this action handles. Case-insensitive match to catch CSV rows that
  // may have been written with different casing.
  const { data: existing } = await supabase
    .from('certifications')
    .select('id, storage_path, verified_at, source, uploaded_by')
    .eq('kind', 'ambassador')
    .ilike('email', email)
    .maybeSingle()

  if (existing?.verified_at) {
    throw new Error(
      'This person already has a verified ambassador cert. Contact admin if you need to replace it.'
    )
  }
  if (
    existing &&
    existing.source === 'user_upload' &&
    existing.uploaded_by !== user.id
  ) {
    throw new Error(
      'Someone else already uploaded a cert for this email (pending review). Contact admin to reset it.'
    )
  }

  // Auto-link to profile if one exists with this email — matches the CSV
  // loader pattern so pre-loaded rows fold naturally into the profile once
  // that person signs up.
  const { data: matchProfile } = await supabase
    .from('profiles')
    .select('id, first_name, last_name')
    .ilike('email', email)
    .maybeSingle()

  const firstName = args.firstName?.trim() || matchProfile?.first_name || null
  const lastName = args.lastName?.trim() || matchProfile?.last_name || null

  if (existing) {
    // Replace — delete the old PDF (if it changed) and update the row.
    if (existing.storage_path && existing.storage_path !== args.storagePath) {
      await supabase.storage
        .from('certifications')
        .remove([existing.storage_path])
    }
    const { data: updated, error } = await supabase
      .from('certifications')
      .update({
        storage_path: args.storagePath,
        source: 'user_upload',
        profile_id: matchProfile?.id ?? null,
        first_name: firstName,
        last_name: lastName,
        email,
        verified_at: null,
        verified_by: null,
        uploaded_by: user.id,
        uploaded_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select(
        'id, source, storage_path, verified_at, valid_through, uploaded_at, uploaded_by, email, profile_id'
      )
      .single()
    if (error) throw new Error(error.message)
    revalidatePath('/submit')
    revalidatePath('/settings')
    return { cert: updated as UserAmbassadorCert }
  }

  const { data: inserted, error } = await supabase
    .from('certifications')
    .insert({
      kind: 'ambassador',
      profile_id: matchProfile?.id ?? null,
      first_name: firstName,
      last_name: lastName,
      email,
      source: 'user_upload',
      storage_path: args.storagePath,
      uploaded_by: user.id,
    })
    .select(
      'id, source, storage_path, verified_at, valid_through, uploaded_at, uploaded_by, email, profile_id'
    )
    .single()

  if (error) throw new Error(error.message)
  revalidatePath('/submit')
  revalidatePath('/settings')
  return { cert: inserted as UserAmbassadorCert }
}

/**
 * Remove an unverified user_upload cert keyed by email. Only works if the
 * signed-in user was the original uploader — RLS also enforces this. No-op
 * if there's nothing to remove.
 */
export async function deleteAmbassadorCertForEmail(email: string): Promise<{ ok: true }> {
  const { supabase, user } = await requireUser()

  const cleaned = email.trim().toLowerCase()
  if (!cleaned) throw new Error('Email is required.')

  const { data: existing } = await supabase
    .from('certifications')
    .select('id, storage_path, verified_at, uploaded_by')
    .eq('kind', 'ambassador')
    .eq('source', 'user_upload')
    .ilike('email', cleaned)
    .maybeSingle()

  if (!existing) return { ok: true }
  if (existing.verified_at) {
    throw new Error(
      'This certification has been verified by an admin — contact them to remove it.'
    )
  }
  if (existing.uploaded_by !== user.id) {
    throw new Error(
      "You can't remove a cert someone else uploaded. Contact admin to reset it."
    )
  }

  if (existing.storage_path) {
    await supabase.storage.from('certifications').remove([existing.storage_path])
  }
  const { error } = await supabase
    .from('certifications')
    .delete()
    .eq('id', existing.id)
  if (error) throw new Error(error.message)

  revalidatePath('/submit')
  revalidatePath('/settings')
  return { ok: true }
}
