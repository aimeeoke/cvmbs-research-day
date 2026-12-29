import { createClient } from '@/lib/supabase/server'
import { richTextToPlainText } from '@/lib/rich-text'

export type NeedsReviewAbstract = {
  submissionId: string
  presenterName: string | null
  titlePlain: string
  reason: 'no_mentor_1' | 'mentor_1_not_listed' | 'mentor_1_no_dept'
  reasonLabel: string
}

type AuthorRow = {
  display_name: string | null
  is_presenter: boolean
  is_mentor: boolean
  mentor_slot: 'cvmbs_1' | 'cvmbs_2' | 'external' | null
  faculty_id: string | null
  faculty: { department_id: string | null } | null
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

  out.sort((a, b) => {
    const la = (a.presenterName ?? '').split(/\s+/).pop() ?? ''
    const lb = (b.presenterName ?? '').split(/\s+/).pop() ?? ''
    return la.toLowerCase().localeCompare(lb.toLowerCase())
      || a.titlePlain.toLowerCase().localeCompare(b.titlePlain.toLowerCase())
  })
  return out
}
