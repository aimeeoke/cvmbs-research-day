import Link from 'next/link'
import { Mic } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { OralReviewBrowser, type OralCandidate } from './oral-review-browser'
import { ReleaseToggle } from './release-toggle'

export const metadata = { title: 'Oral review · Admin' }
export const dynamic = 'force-dynamic'

// Hard-constraint filter: anyone pre-removed never reaches the committee.
// Keep this logic tight so the list the committee sees is only people
// who clearly asked for an oral slot AND have the capacity profile to
// be considered.
const EXCLUDED_FORMATS = new Set(['Poster only', 'No preference'])
const EXCLUDED_CLASSIFICATIONS = new Set([
  'Undergraduate Student',
  'Research Staff',
])

export default async function OralReviewPage() {
  const supabase = await createClient()
  const user = await getCurrentUser()
  const isAdmin = !!user?.isAdmin

  const [
    { data: departments },
    { data: submissionsRaw, error },
    { data: selected },
    { data: eventRow },
  ] = await Promise.all([
    supabase.from('departments').select('id, name').order('sort_order'),
    supabase
      .from('submissions')
      .select(
        `id, title, status,
         department_id, program, classification,
         session_preference, preferred_presentation_type,
         research_type, research_stage,
         previously_presented, previous_format, presenter_previous_rd_count,
         submission_authors(
           display_name, is_presenter, is_mentor, position,
           department_id, affiliation, faculty_id, mentor_slot,
           faculty:faculty_id(department_id)
         )`
      )
      .in('status', ['submitted', 'finalized']),
    supabase.from('oral_review_selections').select('submission_id'),
    supabase
      .from('events')
      .select('assignments_released_at')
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

  const depts = new Map<string, string>()
  for (const d of departments ?? []) depts.set(d.id, d.name)

  type RawRow = {
    id: string
    title: string | null
    status: string
    department_id: string | null
    program: string | null
    classification: string | null
    session_preference: string | null
    preferred_presentation_type: string | null
    research_type: string | null
    research_stage: string | null
    previously_presented: boolean | null
    previous_format: string | null
    presenter_previous_rd_count: number | null
    submission_authors:
      | {
          display_name: string | null
          is_presenter: boolean
          is_mentor: boolean
          position: number
          department_id: string | null
          affiliation: string | null
          faculty_id: string | null
          mentor_slot: string | null
          faculty: { department_id: string | null } | null
        }[]
      | null
  }

  const resolveAuthorDeptName = (a: {
    department_id: string | null
    faculty: { department_id: string | null } | null
  }): string | null => {
    const id = a.department_id ?? a.faculty?.department_id ?? null
    return id ? depts.get(id) ?? null : null
  }

  const rawRows = (submissionsRaw ?? []) as unknown as RawRow[]

  const candidates: OralCandidate[] = []

  for (const r of rawRows) {
    // Hard filter 1 — format preference
    if (
      !r.preferred_presentation_type ||
      EXCLUDED_FORMATS.has(r.preferred_presentation_type)
    ) {
      continue
    }
    // Hard filter 2 — classification
    if (r.classification && EXCLUDED_CLASSIFICATIONS.has(r.classification)) {
      continue
    }
    // Hard filter 3 — prior oral presenter
    if (r.previously_presented && r.previous_format === 'Oral') continue

    const authors = (r.submission_authors ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
    const presenter = authors.find((a) => a.is_presenter) ?? null
    const mentorCvmbs1 = authors.find((m) => m.mentor_slot === 'cvmbs_1') ?? null
    const mentorCvmbs2 = authors.find((m) => m.mentor_slot === 'cvmbs_2') ?? null
    const mentorExternal =
      authors.find((m) => m.mentor_slot === 'external') ?? null

    const mentorParts: string[] = []
    if (mentorCvmbs1) {
      const name = stripAffiliation(mentorCvmbs1.display_name ?? '')
      const dept = resolveAuthorDeptName(mentorCvmbs1)
      mentorParts.push(dept ? `${name} (${dept})` : name)
    }
    if (mentorCvmbs2) {
      const name = stripAffiliation(mentorCvmbs2.display_name ?? '')
      const dept = resolveAuthorDeptName(mentorCvmbs2)
      mentorParts.push(dept ? `${name} (${dept})` : name)
    }
    if (mentorExternal) {
      const name = stripAffiliation(mentorExternal.display_name ?? '')
      const aff = mentorExternal.affiliation
      mentorParts.push(aff ? `${name} (${aff})` : name)
    }

    candidates.push({
      id: r.id,
      presenter_name: presenter?.display_name
        ? stripAffiliation(presenter.display_name)
        : '(no presenter)',
      classification: r.classification,
      department_name: r.department_id
        ? depts.get(r.department_id) ?? null
        : null,
      program: r.program,
      title: r.title ?? '',
      research_type: r.research_type,
      research_stage: r.research_stage,
      session_preference: r.session_preference,
      preferred_presentation_type: r.preferred_presentation_type,
      previously_presented: r.previously_presented,
      previous_format: r.previous_format,
      presenter_previous_rd_count: r.presenter_previous_rd_count,
      mentors: mentorParts,
    })
  }

  // Sort for readability — last name A→Z
  candidates.sort((a, b) => {
    const la = lastNameOf(a.presenter_name)
    const lb = lastNameOf(b.presenter_name)
    return la.localeCompare(lb)
  })

  const selectedIds = new Set(
    (selected ?? []).map((row) => row.submission_id as string)
  )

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
          <Mic size={26} />
          Oral review
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Curated candidates for the 32 oral slots. Undergrads, Research Staff,
          people who asked for a poster or no preference, and anyone who&apos;s
          previously presented orally at Research Day are already excluded.
          Tick a presenter to pencil them in; the counters below update live.
        </p>
      </div>

      <ReleaseToggle
        releasedAt={eventRow?.assignments_released_at ?? null}
        canToggle={isAdmin}
      />

      <OralReviewBrowser
        candidates={candidates}
        initialSelectedIds={Array.from(selectedIds)}
      />
    </div>
  )
}

// display_name for Other Mentor etc. may include " · Affiliation" suffix.
function stripAffiliation(name: string): string {
  const idx = name.indexOf(' · ')
  return (idx === -1 ? name : name.slice(0, idx)).trim()
}

function lastNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return parts.length > 0 ? parts[parts.length - 1].toLowerCase() : ''
}
