import { redirect } from 'next/navigation'
import { CheckCircle2, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import {
  effectiveUserHasAccess,
  getFacultyIdForUser,
} from '@/lib/impersonation'
import type { SubmissionStatus } from '@/lib/types/database'
import { NewSubmissionButton } from './new-submission-button'
import { AbstractsTable, type AbstractRow } from './abstracts-table'

export const metadata = { title: 'Abstract Portal · CVMBS Research Day' }

type PageSearchParams = Promise<{ flash?: string; id?: string }>

type AuthorRow = {
  display_name: string | null
  email: string | null
  is_presenter: boolean
  is_mentor: boolean
  profile_id: string | null
  faculty_id: string | null
  profiles: { first_name: string | null; last_name: string | null; full_name: string | null } | null
  faculty: { full_name: string | null } | null
}

// Narrower view of each author for the access check. RLS runs as the real
// admin (sees all), so when impersonating we simulate the target user's
// visibility in JS using the five RLS paths.

type SubmissionRow = {
  id: string
  title: string
  status: SubmissionStatus
  submitter_id: string
  withdrawal_requested_at: string | null
  created_at: string
  submission_authors: AuthorRow[]
}

export default async function AbstractsPage({
  searchParams,
}: {
  searchParams: PageSearchParams
}) {
  const params = await searchParams
  const flash = flashMessage(params.flash)
  const user = await getCurrentUser()
  if (!user) redirect('/login?redirect=/abstracts')

  const supabase = await createClient()

  const [
    { data: submissions, error },
    { data: eventRow },
    { data: oralSelectionsRaw },
  ] = await Promise.all([
    supabase
      .from('submissions')
      .select(
        `id, title, status, submitter_id, withdrawal_requested_at, created_at,
         submission_authors(
           display_name, email, is_presenter, is_mentor, profile_id, faculty_id,
           profiles(first_name, last_name, full_name),
           faculty(full_name)
         )`
      )
      .returns<SubmissionRow[]>(),
    supabase
      .from('events')
      .select('assignments_released_at')
      .eq('is_active', true)
      .maybeSingle(),
    // RLS only returns rows the viewer is allowed to see. Post-release, that
    // includes rows for any submission the viewer can access (their own, or
    // ones they mentor / are presenter on). Pre-release it's empty for non-
    // admins — matches "assignment hidden" behavior.
    supabase.from('oral_review_selections').select('submission_id'),
  ])

  const assignmentsReleased = !!eventRow?.assignments_released_at
  const oralSelectedIds = new Set(
    ((oralSelectionsRaw ?? []) as { submission_id: string }[]).map(
      (r) => r.submission_id
    )
  )

  if (error) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <p className="text-red-900 font-medium">Could not load your abstracts.</p>
          <p className="text-sm text-red-800 mt-1">{error.message}</p>
        </div>
      </div>
    )
  }

  // When impersonating, filter the admin's all-access view down to what the
  // target user would see. Non-impersonating admins keep seeing everything
  // via /admin/abstracts; the regular /abstracts portal is scoped to "your"
  // abstracts, which for admin means all because of RLS.
  const impersonating = !!user.impersonator
  const userFacultyId = impersonating ? await getFacultyIdForUser(user.id) : null
  const visibleSubmissions = impersonating
    ? (submissions ?? []).filter((s) =>
        effectiveUserHasAccess({
          submitterId: s.submitter_id,
          authors: s.submission_authors ?? [],
          userId: user.id,
          userEmail: user.email,
          userFacultyId,
        })
      )
    : (submissions ?? [])

  const rows: AbstractRow[] = visibleSubmissions.map((s) => {
    const base = summarize(s, user.id, user.email)
    const assignedPresentationType: 'Oral' | 'Poster' | null =
      assignmentsReleased
        ? oralSelectedIds.has(s.id)
          ? 'Oral'
          : 'Poster'
        : null
    return { ...base, assignedPresentationType }
  })

  rows.sort((a, b) => {
    const la = presenterSortKey(a)
    const lb = presenterSortKey(b)
    if (!la && !lb) return 0
    if (!la) return 1
    if (!lb) return -1
    const byLast = la.localeCompare(lb)
    if (byLast !== 0) return byLast
    return (a.presenterFirst ?? '').localeCompare(b.presenterFirst ?? '')
  })

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-[#1E4D2B]">Abstract Portal</h1>
          <p className="text-sm text-gray-600 mt-1">
            Your abstracts and any you can edit as a mentor.
          </p>
        </div>
        <NewSubmissionButton />
      </div>

      {flash && (
        <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900 flex items-start gap-2">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-700 mt-0.5" />
          <p>{flash}</p>
        </div>
      )}

      <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-1">
        <p className="font-semibold">Before you create a new submission:</p>
        <p>
          Because of space and time constraints, presenters may only present a
          single abstract. If more than one abstract is created for the same
          presenter, <strong>only the first one submitted</strong> will be accepted.
        </p>
        <p>
          Mentors and lab managers submitting on behalf of a presenter: use the
          presenter&apos;s real email in the Presenter row so the record credits correctly.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-8 text-center">
          <FileText className="mx-auto h-10 w-10 text-gray-400" />
          <p className="mt-2 text-gray-700 font-medium">No abstracts yet.</p>
          <p className="text-sm text-gray-500">
            Click <em>New submission</em> to start your first draft.
          </p>
        </div>
      ) : (
        <AbstractsTable rows={rows} assignmentsReleased={assignmentsReleased} />
      )}
    </div>
  )
}

function summarize(s: SubmissionRow, userId: string, userEmail: string | null) {
  const presenter = (s.submission_authors ?? []).find((a) => a.is_presenter)
  const presenterFirst = presenter?.profiles?.first_name ?? null
  const presenterLast = presenter?.profiles?.last_name ?? null
  const presenterDisplay =
    presenter?.profiles?.full_name ??
    presenter?.faculty?.full_name ??
    presenter?.display_name ??
    null
  const presenterEmail = presenter?.email ?? null

  const myEmail = (userEmail ?? '').toLowerCase()
  const myRoles: string[] = []
  if (s.submitter_id === userId) myRoles.push('Submitter')
  const mentorRow = (s.submission_authors ?? []).find(
    (a) => a.is_mentor && (a.profile_id === userId || (a.email && a.email.toLowerCase() === myEmail))
  )
  if (mentorRow) myRoles.push('Mentor')
  const presenterMatch = presenter && (
    presenter.profile_id === userId ||
    (presenter.email && presenter.email.toLowerCase() === myEmail)
  )
  if (presenterMatch) myRoles.push('Presenter')
  if (myRoles.length === 0) myRoles.push('Author')

  return {
    id: s.id,
    title: s.title,
    status: s.status,
    presenterFirst,
    presenterLast,
    presenterDisplay,
    presenterEmail,
    myRoles,
    editable: s.status === 'draft' || s.status === 'submitted',
    isSubmitter: s.submitter_id === userId,
    withdrawalRequestedAt: s.withdrawal_requested_at,
  }
}

function presenterSortKey(r: AbstractRow): string {
  if (r.presenterLast) return r.presenterLast.toLowerCase()
  // Fall back to parsing the last token of whichever display name we have.
  const display = r.presenterDisplay ?? r.presenterFirst ?? ''
  const parts = display.trim().split(/\s+/).filter(Boolean)
  return parts.length ? parts[parts.length - 1].toLowerCase() : ''
}

function flashMessage(flash: string | undefined): string | null {
  switch (flash) {
    case 'saved':
      return 'Draft saved. Your abstract is safe — come back and finish anytime.'
    case 'submitted':
      return 'Submitted! You can keep editing your abstract until the deadline.'
    case 'finalized':
      return 'Finalized and locked. No more edits — see you at Research Day!'
    default:
      return null
  }
}
