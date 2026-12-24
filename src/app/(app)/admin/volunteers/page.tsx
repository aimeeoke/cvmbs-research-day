import Link from 'next/link'
import { HandHeart } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { AdminVolunteersBrowser, type EventSignupRow, type JudgeRow } from './volunteers-browser'
import { computeJudgeNeeds } from './judge-needs'

export const metadata = { title: 'Volunteers · Admin' }
export const dynamic = 'force-dynamic'

export default async function AdminVolunteersPage() {
  const supabase = await createClient()

  const { data: event } = await supabase
    .from('events')
    .select('id')
    .eq('is_active', true)
    .maybeSingle()

  if (!event) {
    return (
      <div className="max-w-5xl mx-auto p-4 sm:p-6">
        <p className="text-sm text-gray-600">No active event.</p>
      </div>
    )
  }

  const [
    { data: rolesRaw },
    { data: signupsRaw },
    { data: judgesRaw },
    { data: submissionsRaw },
  ] = await Promise.all([
    supabase
      .from('volunteer_roles')
      .select(
        'id, phase, time_label, description, min_count, backup_count, sort_order'
      )
      .eq('event_id', event.id)
      .order('sort_order'),
    supabase
      .from('volunteer_signups')
      .select(
        `id, role_id, user_id, display_name, phone, created_at,
         profile:profiles!volunteer_signups_user_id_fkey(first_name, last_name, full_name, email)`
      )
      .order('created_at'),
    supabase
      .from('judge_registrations')
      .select(
        'id, first_name, last_name, email, eligibility, detailed_role, preferred_time_slots, preferred_formats, conflicts, cancelled_at, status, status_set_at, created_at'
      )
      .eq('event_id', event.id)
      .order('created_at'),
    supabase
      .from('submissions')
      .select('classification, session_preference, status')
      .eq('event_id', event.id)
      .in('status', ['submitted', 'finalized']),
  ])

  type SignupRaw = {
    id: string
    role_id: string
    user_id: string
    display_name: string
    phone: string
    created_at: string
    profile:
      | {
          first_name: string | null
          last_name: string | null
          full_name: string | null
          email: string | null
        }
      | {
          first_name: string | null
          last_name: string | null
          full_name: string | null
          email: string | null
        }[]
      | null
  }

  const signups = (signupsRaw ?? []) as unknown as SignupRaw[]

  const eventSignupsByRole = new Map<string, EventSignupRow[]>()
  for (const s of signups) {
    const p = Array.isArray(s.profile) ? s.profile[0] ?? null : s.profile
    const accountName =
      formatName(p?.first_name, p?.last_name, p?.full_name) ?? ''
    const list = eventSignupsByRole.get(s.role_id) ?? []
    list.push({
      id: s.id,
      display_name: s.display_name,
      account_name: accountName,
      email: p?.email ?? '',
      phone: s.phone,
      signed_up_at: s.created_at,
    })
    eventSignupsByRole.set(s.role_id, list)
  }

  const eventRoles = (rolesRaw ?? []).map((r) => {
    const signupsForRole = eventSignupsByRole.get(r.id) ?? []
    const cap = r.min_count + r.backup_count
    return {
      id: r.id,
      phase: r.phase as
        | 'friday_afternoon'
        | 'saturday_morning'
        | 'saturday_afternoon'
        | 'saturday_evening',
      time_label: r.time_label,
      description: r.description,
      min_count: r.min_count,
      cap,
      signups: signupsForRole.map((s, i) => ({
        ...s,
        slot_kind: (i < r.min_count ? 'primary' : 'backup') as
          | 'primary'
          | 'backup',
      })),
    }
  })

  const judges: JudgeRow[] = (judgesRaw ?? []).map((j) => ({
    id: j.id,
    first_name: j.first_name,
    last_name: j.last_name,
    email: j.email,
    eligibility: j.eligibility,
    detailed_role: j.detailed_role,
    preferred_time_slots: j.preferred_time_slots ?? [],
    preferred_formats: j.preferred_formats ?? [],
    conflicts: j.conflicts,
    cancelled_at: j.cancelled_at,
    status: (j.status ?? 'pending') as
      | 'pending'
      | 'approved'
      | 'backup'
      | 'declined',
    status_set_at: j.status_set_at,
    created_at: j.created_at,
  }))

  const judgeNeeds = computeJudgeNeeds({
    submissions: (submissionsRaw ?? []) as Array<{
      classification: string | null
      session_preference: string | null
    }>,
    judges: judges.map((j) => ({
      eligibility: j.eligibility,
      cancelled_at: j.cancelled_at,
      preferred_time_slots: j.preferred_time_slots,
      preferred_formats: j.preferred_formats,
    })),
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
          <HandHeart size={26} />
          Volunteers
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Judge sign-ups and event-helper sign-ups. Phone numbers are visible
          here only.
        </p>
      </div>

      <AdminVolunteersBrowser
        eventRoles={eventRoles}
        judges={judges}
        judgeNeeds={judgeNeeds}
      />
    </div>
  )
}

function formatName(
  first: string | null | undefined,
  last: string | null | undefined,
  full: string | null | undefined
): string | null {
  const f = (first ?? '').trim()
  const l = (last ?? '').trim()
  if (f || l) return `${f}${f && l ? ' ' : ''}${l}`
  const fl = (full ?? '').trim()
  return fl || null
}
