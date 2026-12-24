import Link from 'next/link'
import { HandHeart } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { getCurrentUser } from '@/lib/auth'
import { EventSignUp, type EventRole, type Slot } from './event-signup'

export const metadata = { title: 'Event volunteer · CVMBS Research Day' }
export const dynamic = 'force-dynamic'

const PHASE_ORDER = [
  'friday_afternoon',
  'saturday_morning',
  'saturday_afternoon',
  'saturday_evening',
] as const
type Phase = (typeof PHASE_ORDER)[number]

const PHASE_LABELS: Record<Phase, { title: string; blurb: string }> = {
  friday_afternoon: {
    title: 'Friday afternoon (January 22)',
    blurb: 'Day-before poster-board setup at TMI.',
  },
  saturday_morning: {
    title: 'Saturday morning',
    blurb: 'Check-in tables, poster hanging, Session I moderators, morning swag table.',
  },
  saturday_afternoon: {
    title: 'Saturday afternoon',
    blurb:
      'Session II moderators, post-session poster takedown, and reception setup.',
  },
  saturday_evening: {
    title: 'Saturday evening',
    blurb: 'End-of-day pack-up.',
  },
}

export default async function EventVolunteerPage() {
  const supabase = await createClient()
  const user = await getCurrentUser()

  const { data: event } = await supabase
    .from('events')
    .select('id, name, event_date')
    .eq('is_active', true)
    .maybeSingle()

  if (!event) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <p className="text-sm text-gray-600">No active event right now.</p>
      </div>
    )
  }

  // Public page only queries display_name — NOT phone, NOT email, NOT
  // profile row. Keeps the privacy guarantee at the query level, not just
  // the render level.
  //
  // Sign-ups are fetched via the service-role client because the
  // volunteer_signups RLS is self-only (owner + admin). The public page
  // needs to show *everyone's* name regardless of who's viewing, so we
  // bypass RLS here and strictly limit the selected columns to the
  // non-sensitive four.
  const adminClient = createServiceRoleClient()
  const [{ data: rolesRaw }, { data: signupsRaw }] = await Promise.all([
    supabase
      .from('volunteer_roles')
      .select(
        'id, phase, time_label, description, min_count, backup_count, sort_order'
      )
      .eq('event_id', event.id)
      .order('sort_order'),
    adminClient
      .from('volunteer_signups')
      .select('id, role_id, user_id, display_name, created_at')
      .order('created_at'),
  ])

  type SignupRow = {
    id: string
    role_id: string
    user_id: string
    display_name: string
    created_at: string
  }

  const signups = (signupsRaw ?? []) as unknown as SignupRow[]

  const roles: EventRole[] = (rolesRaw ?? []).map((r) => {
    const roleSignups = signups.filter((s) => s.role_id === r.id)
    const cap = r.min_count + r.backup_count
    const slots: Slot[] = []
    for (let i = 0; i < cap; i++) {
      const sign = roleSignups[i] ?? null
      const kind: Slot['kind'] = i < r.min_count ? 'primary' : 'backup'
      if (sign) {
        slots.push({
          kind,
          state: 'filled',
          name: sign.display_name || 'Volunteer',
          isMe: user ? sign.user_id === user.id : false,
        })
      } else {
        slots.push({ kind, state: 'empty' })
      }
    }
    // Is the current user already signed up for this role? Capture their
    // index so the UI can label it + offer cancel.
    const myIndex = user
      ? roleSignups.findIndex((s) => s.user_id === user.id)
      : -1
    return {
      id: r.id,
      phase: r.phase as Phase,
      time_label: r.time_label,
      description: r.description,
      min_count: r.min_count,
      backup_count: r.backup_count,
      slots,
      myIndex,
    }
  })

  const groupedByPhase: Record<Phase, EventRole[]> = {
    friday_afternoon: [],
    saturday_morning: [],
    saturday_afternoon: [],
    saturday_evening: [],
  }
  for (const r of roles) {
    // Defensive: skip rows whose phase isn't one of the four known values.
    // Protects the page from crashing if volunteer_roles has stale data
    // from an older migration draft.
    if (groupedByPhase[r.phase]) {
      groupedByPhase[r.phase].push(r)
    }
  }

  // Prefill from the profile. The sign-up input is editable so volunteers
  // can type a display variant (nickname, preferred form, etc.), but we
  // still store their user_id alongside so the committee knows who it is.
  const prefillName =
    formatName(
      user?.profile?.first_name,
      user?.profile?.last_name,
      user?.profile?.full_name
    ) ?? ''

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-[#1E4D2B] flex items-center gap-2">
          <HandHeart size={28} />
          Event volunteers
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Sign up for a specific station. The first slots on each role are
          primary; the rest are backup in case someone needs to drop out.
        </p>
      </div>

      {!user && (
        <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
          <Link
            href="/login?redirect=/volunteer/event"
            className="font-semibold underline"
          >
            Sign in
          </Link>{' '}
          to sign up for a station. You can view the roles and current
          volunteers without signing in.
        </div>
      )}

      {PHASE_ORDER.map((phase) => {
        const list = groupedByPhase[phase]
        if (list.length === 0) return null
        const meta = PHASE_LABELS[phase]
        return (
          <section key={phase} className="space-y-3">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">
                {meta.title}
              </h2>
              <p className="text-xs text-gray-500">{meta.blurb}</p>
            </div>
            <EventSignUp
              roles={list}
              isAuthed={!!user}
              prefillName={prefillName}
            />
          </section>
        )
      })}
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
