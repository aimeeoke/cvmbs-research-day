import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import type {
  PreferredPresentationType,
  SessionPreference,
  SubmissionStatus,
} from '@/lib/types/database'
import { SubmitForm } from '../../../submit/submit-form'
import type {
  AuthorInput,
  SubmissionInput,
} from '../../../submit/actions'
import type { FacultyOption } from '../../../submit/submit-authors'
import { richTextToPlainText } from '@/lib/rich-text'
import { AdminDeleteButton } from '../admin-delete-button'

export const metadata = { title: 'Abstract · Admin' }

type PageParams = Promise<{ id: string }>

export default async function AdminAbstractDetail({
  params,
}: {
  params: PageParams
}) {
  const { id } = await params
  const supabase = await createClient()
  const currentUser = await getCurrentUser()

  const [
    { data: event },
    { data: departments },
    { data: facultyRows },
    { data: submission, error: subErr },
    { data: oralSelection },
  ] = await Promise.all([
    supabase.from('events').select('*').eq('is_active', true).maybeSingle(),
    supabase.from('departments').select('id, name, short_name').order('sort_order'),
    supabase
      .from('faculty')
      .select(
        'id, full_name, email, is_active, my_green_labs_certified, green_paw_certified, department_id, departments(name)'
      )
      .eq('is_active', true)
      .order('full_name'),
    supabase
      .from('submissions')
      .select('*, submission_authors(*)')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('oral_review_selections')
      .select('submission_id')
      .eq('submission_id', id)
      .maybeSingle(),
  ])

  if (subErr || !submission) {
    return (
      <div className="max-w-2xl mx-auto p-6">
        <Link
          href="/admin/abstracts"
          className="text-xs text-gray-500 hover:text-gray-700 underline"
        >
          ← Back to abstracts
        </Link>
        <div className="mt-4 bg-red-50 border border-red-200 rounded-md p-4">
          <p className="text-red-900 font-medium">Abstract not found.</p>
          <p className="text-sm text-red-800 mt-1">
            The submission may have been deleted.
          </p>
        </div>
      </div>
    )
  }

  const facultyOptions: FacultyOption[] = (facultyRows ?? []).map((f) => {
    const dept = (f as unknown as { departments: { name: string } | null }).departments
    return {
      id: f.id,
      full_name: f.full_name,
      department_name: dept?.name ?? null,
      green_labs_certified: !!(f.my_green_labs_certified || f.green_paw_certified),
      email: (f as { email?: string | null }).email ?? null,
    }
  })

  const rawAuthors =
    (submission as { submission_authors?: unknown[] }).submission_authors ?? []

  const initialAuthors: AuthorInput[] = rawAuthors
    .map(
      (row) =>
        row as {
          id: string
          position: number
          profile_id: string | null
          faculty_id: string | null
          display_name: string | null
          email: string | null
          department_id: string | null
          affiliation: string | null
          is_presenter: boolean
          is_mentor: boolean
          mentor_slot: 'cvmbs_1' | 'cvmbs_2' | 'external' | null
        }
    )
    .sort((a, b) => a.position - b.position)
    .map((a) => ({
      id: a.id,
      position: a.position,
      profile_id: a.profile_id,
      faculty_id: a.faculty_id,
      display_name: a.display_name,
      email: a.email,
      department_id: a.department_id ?? null,
      affiliation: a.affiliation ?? null,
      is_presenter: a.is_presenter,
      is_mentor: a.is_mentor,
      mentor_slot: a.mentor_slot ?? null,
    }))

  const initial: SubmissionInput = {
    title: submission.title ?? '',
    abstract: submission.abstract ?? '',
    classification: submission.classification ?? null,
    department_id: submission.department_id ?? null,
    program: (submission as { program?: string | null }).program ?? null,
    research_type: submission.research_type ?? null,
    research_stage: submission.research_stage ?? null,
    funding: submission.funding ?? null,
    affiliations: (submission.affiliations as string[] | null) ?? [],
    preferred_presentation_type:
      (submission.preferred_presentation_type as PreferredPresentationType | null) ?? null,
    session_preference:
      (submission.session_preference as SessionPreference | null) ?? null,
    previously_presented: submission.previously_presented,
    previous_format: (submission.previous_format as 'Oral' | 'Poster' | null) ?? null,
    presenter_previous_rd_count:
      (submission as { presenter_previous_rd_count?: number | null })
        .presenter_previous_rd_count ?? null,
    byline: (submission as { byline?: string | null }).byline ?? null,
    authors: initialAuthors,
    removed_author_ids: [],
  }

  const withdrawalPending =
    submission.withdrawal_requested_at && submission.status !== 'withdrawn'

  const titlePlain = richTextToPlainText(submission.title ?? '').trim()
  const presenter = (submission as { submission_authors?: Array<{ display_name: string | null; is_presenter: boolean }> })
    .submission_authors?.find((a) => a.is_presenter)
  const deleteLabel = `${titlePlain || 'Untitled draft'}${presenter?.display_name ? ` — ${presenter.display_name}` : ''}`

  return (
    <div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/admin/abstracts"
            className="text-xs text-gray-500 hover:text-gray-700 underline"
          >
            ← Back to abstracts
          </Link>
          {currentUser?.isAdmin && (
            <AdminDeleteButton
              submissionId={submission.id}
              label={deleteLabel}
              variant="full"
              redirectTo="/admin/abstracts"
            />
          )}
        </div>
        {withdrawalPending && (
          <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <strong>Withdrawal requested.</strong>{' '}
            {submission.withdrawal_requested_reason ?? '(no reason given)'}{' '}
            —{' '}
            <Link
              href="/admin/requests"
              className="font-semibold underline hover:text-amber-950"
            >
              review in Requests
            </Link>
          </div>
        )}
      </div>

      <SubmitForm
        submissionId={submission.id}
        status={submission.status as SubmissionStatus}
        initial={initial}
        initialUpdatedAt={submission.updated_at as string}
        departments={(departments ?? []).map((d) => ({
          id: d.id,
          name: d.name,
          short_name: (d as { short_name?: string | null }).short_name ?? null,
        }))}
        facultyOptions={facultyOptions}
        editingLocked
        finalizeDeadline={event?.finalize_deadline_at ?? null}
        submissionClosesAt={event?.submission_closes_at ?? null}
        isSubmitter={false}
        adminView
        assignmentsReleased={
          !!(event as { assignments_released_at?: string | null })
            ?.assignments_released_at
        }
        assignedPresentationType={
          (event as { assignments_released_at?: string | null })
            ?.assignments_released_at
            ? oralSelection
              ? 'Oral'
              : 'Poster'
            : null
        }
      />
    </div>
  )
}
