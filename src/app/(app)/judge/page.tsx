import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import type { JudgeEligibility, JudgeFormat } from '@/lib/types/database'
import { JudgeForm, type FormatOption, type TimeSlot } from './judge-form'

export const metadata = { title: 'Volunteer to Judge · CVMBS Research Day' }

const TIME_SLOTS: TimeSlot[] = [
  {
    id: 'undergrad_poster',
    label: '10:00 – 10:45 am',
    hint: 'Undergraduate poster session',
  },
  {
    id: 'session_1',
    label: '11:00 am – 1:00 pm',
    hint: 'Session I — Oral 1A/1B + poster session 1 (odd numbers)',
  },
  {
    id: 'session_2',
    label: '1:15 – 3:15 pm',
    hint: 'Session II — Oral 2A/2B + poster session 2 (even numbers)',
  },
]

const FORMATS: FormatOption[] = [
  {
    id: 'oral',
    label: 'Oral presentations',
    hint: 'Faculty only — judge trainee talks in the auditorium.',
  },
  {
    id: 'poster_regular',
    label: 'Regular poster session',
    hint: 'Faculty and advanced-stage trainees. Advanced trainees will not be assigned to other advanced trainees.',
  },
  {
    id: 'poster_undergrad',
    label: 'Undergraduate poster session',
    hint: 'Anyone can judge except undergraduates themselves.',
  },
]

export default async function JudgePage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login?redirect=/judge')

  const supabase = await createClient()

  const { data: event } = await supabase
    .from('events')
    .select('id')
    .eq('is_active', true)
    .maybeSingle()

  const { data: existing } = event
    ? await supabase
        .from('judge_registrations')
        .select(
          'first_name, last_name, email, eligibility, detailed_role, preferred_time_slots, preferred_formats, conflicts, cancelled_at, status'
        )
        .eq('event_id', event.id)
        .eq('user_id', user.id)
        .maybeSingle()
    : { data: null }

  const existingTyped = existing
    ? {
        ...existing,
        eligibility: existing.eligibility as JudgeEligibility,
        preferred_formats: existing.preferred_formats as JudgeFormat[],
        status: (existing.status ?? 'pending') as
          | 'pending'
          | 'approved'
          | 'backup'
          | 'declined',
      }
    : null

  return (
    <JudgeForm
      defaultFirstName={user.profile?.first_name ?? ''}
      defaultLastName={user.profile?.last_name ?? ''}
      defaultEmail={user.email}
      timeSlots={TIME_SLOTS}
      formats={FORMATS}
      existing={existingTyped}
    />
  )
}
