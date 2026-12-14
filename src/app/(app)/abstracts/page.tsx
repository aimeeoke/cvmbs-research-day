import { redirect } from 'next/navigation'
import { CheckCircle2, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import type { SubmissionStatus } from '@/lib/types/database'
import { RichTextView } from '@/components/rich-text-view'
import { richTextIsEmpty } from '@/lib/rich-text'
import { NewSubmissionButton } from './new-submission-button'
import { RowActions } from './row-actions'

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
      .order('created_at', { ascending: false })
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

  const rows = (submissions ?? []).map((s) => {
    const base = summarize(s, user.id, user.email)
    const assignedPresentationType: 'Oral' | 'Poster' | null =
      assignmentsReleased
        ? oralSelectedIds.has(s.id)
          ? 'Oral'
          : 'Poster'
        : null
    return { ...base, assignedPresentationType }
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
        <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl shadow-sm">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-gray-50 text-gray-700 text-xs uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Presenter</th>
                <th className="px-4 py-3 text-left font-semibold">Title</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                {assignmentsReleased && (
                  <th className="px-4 py-3 text-left font-semibold">Format</th>
                )}
                <th className="px-4 py-3 text-left font-semibold">My role</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-gray-900">
                      {r.presenterFirst || r.presenterLast
                        ? `${r.presenterFirst ?? ''} ${r.presenterLast ?? ''}`.trim()
                        : r.presenterDisplay || <em className="text-gray-400">Not set</em>}
                    </div>
                    {r.presenterEmail && (
                      <div className="text-xs text-gray-500">{r.presenterEmail}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top text-gray-800">
                    {richTextIsEmpty(r.title) ? (
                      <em className="text-gray-400">Untitled draft</em>
                    ) : (
                      <RichTextView html={r.title} inline />
                    )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <StatusPill status={r.status} />
                    {r.withdrawalRequestedAt && r.status !== 'withdrawn' && (
                      <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-medium">
                        Withdrawal requested
                      </div>
                    )}
                  </td>
                  {assignmentsReleased && (
                    <td className="px-4 py-3 align-top">
                      {r.assignedPresentationType ? (
                        <FormatPill format={r.assignedPresentationType} />
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-wrap gap-1">
                      {r.myRoles.map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center px-2 py-0.5 rounded bg-gray-100 text-gray-800 text-xs font-medium"
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-right">
                    <RowActions
                      submissionId={r.id}
                      status={r.status}
                      editable={r.editable}
                      isSubmitter={r.isSubmitter}
                      withdrawalRequestedAt={r.withdrawalRequestedAt}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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

function flashMessage(flash: string | undefined): string | null {
  switch (flash) {
    case 'saved':
      return 'Draft saved. Your abstract is safe — come back and finish anytime.'
    case 'submitted':
      return 'Submitted! You can keep editing your abstract until the deadline.'
    default:
      return null
  }
}

function FormatPill({ format }: { format: 'Oral' | 'Poster' }) {
  const tone =
    format === 'Oral'
      ? 'bg-[#1E4D2B] text-white'
      : 'bg-blue-100 text-blue-900'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${tone}`}
    >
      {format}
    </span>
  )
}

function StatusPill({ status }: { status: SubmissionStatus }) {
  const tone =
    status === 'draft'
      ? 'bg-gray-100 text-gray-700'
      : status === 'submitted'
        ? 'bg-blue-100 text-blue-800'
        : status === 'finalized'
          ? 'bg-[#1E4D2B] text-white'
          : 'bg-red-100 text-red-800'
  const label =
    status === 'draft'
      ? 'Draft saved'
      : status === 'submitted'
        ? 'Submitted'
        : status === 'finalized'
          ? 'Finalized'
          : 'Withdrawn'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${tone}`}>
      {label}
    </span>
  )
}
