import Link from 'next/link'
import { Calendar } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { ReleaseToggle } from './release-toggle'
import { SchedulingBrowser, type ScheduleRow } from './scheduling-browser'

export const metadata = { title: 'Scheduling · Admin' }
export const dynamic = 'force-dynamic'

export default async function SchedulingPage() {
  const supabase = await createClient()

  // Only submitted/finalized abstracts belong on a program. Draft and
  // withdrawn abstracts don't need a session/number.
  const [
    { data: submissionsRaw, error },
    { data: oralSelectionsRaw },
    { data: eventRow },
  ] = await Promise.all([
    supabase
      .from('submissions')
      .select(
        `id, title, status, assigned_session, presentation_number,
         session_preference, classification,
         submission_authors(display_name, is_presenter, position)`
      )
      .in('status', ['submitted', 'finalized']),
    supabase.from('oral_review_selections').select('submission_id'),
    supabase
      .from('events')
      .select('schedule_released_at, assignments_released_at')
      .eq('is_active', true)
      .maybeSingle(),
  ])

  if (error) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <p className="text-red-900 font-medium">Could not load abstracts.</p>
          <p className="text-sm text-red-800 mt-1">{error.message}</p>
        </div>
      </div>
    )
  }

  type RawRow = {
    id: string
    title: string | null
    status: string
    assigned_session: string | null
    presentation_number: string | null
    session_preference: string | null
    classification: string | null
    submission_authors:
      | {
          display_name: string | null
          is_presenter: boolean
          position: number
        }[]
      | null
  }

  const raw = (submissionsRaw ?? []) as unknown as RawRow[]
  const oralIds = new Set(
    ((oralSelectionsRaw ?? []) as { submission_id: string }[]).map(
      (r) => r.submission_id
    )
  )
  // Pre-release, treat assigned_format as null -- the committee hasn't
  // committed yet, so the Session dropdown stays disabled. Post-release,
  // presence in oral_review_selections = Oral, absence = Poster.
  const assignmentsReleased = !!eventRow?.assignments_released_at

  const rows: ScheduleRow[] = raw.map((r) => {
    const authors = (r.submission_authors ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
    const presenter = authors.find((a) => a.is_presenter) ?? null
    const assigned_format: 'Oral' | 'Poster' | null = !assignmentsReleased
      ? null
      : oralIds.has(r.id)
        ? 'Oral'
        : 'Poster'
    return {
      id: r.id,
      presenter_name: presenter?.display_name
        ? stripAffiliation(presenter.display_name)
        : null,
      title: r.title ?? '',
      session_preference: r.session_preference,
      classification: r.classification,
      assigned_format,
      assigned_session: r.assigned_session,
      presentation_number: r.presentation_number,
    }
  })

  // Sort by last name A→Z so eyeballing matches other admin surfaces.
  rows.sort((a, b) => {
    const la = lastNameOf(a.presenter_name)
    const lb = lastNameOf(b.presenter_name)
    return la.localeCompare(lb)
  })

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <Link
          href="/admin"
          className="text-xs text-gray-500 hover:text-gray-700 underline"
        >
          ← Admin
        </Link>
        <h1 className="text-3xl font-bold text-[#1E4D2B] mt-1 flex items-center gap-2">
          <Calendar size={26} />
          Scheduling
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Assign each submitted/finalized abstract a session and
          presentation number. Time is derived from the session
          automatically. Changes save on blur. Finalize everything and
          then release to presenters when the schedule is ready.
        </p>
      </div>

      {!assignmentsReleased && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Oral/poster assignments haven&apos;t been released yet, so every
          row shows as <strong>Not assigned</strong> and the Session
          dropdown is disabled. Finish{' '}
          <Link
            href="/admin/oral-review"
            className="font-semibold underline hover:text-amber-950"
          >
            Oral review
          </Link>{' '}
          first.
        </div>
      )}

      <ReleaseToggle
        releasedAt={eventRow?.schedule_released_at ?? null}
      />

      <SchedulingBrowser rows={rows} />
    </div>
  )
}

function stripAffiliation(name: string): string {
  const idx = name.indexOf(' · ')
  return (idx === -1 ? name : name.slice(0, idx)).trim()
}

function lastNameOf(fullName: string | null): string {
  if (!fullName) return ''
  const parts = fullName.trim().split(/\s+/)
  return parts.length > 0 ? parts[parts.length - 1].toLowerCase() : ''
}
