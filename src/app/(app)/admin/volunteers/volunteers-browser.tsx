'use client'

import { useState, useTransition } from 'react'
import { adminRemoveVolunteer, setJudgeStatus } from './actions'
import type { JudgeNeeds } from './judge-needs'

export type EventSignupRow = {
  id: string
  /** Name the volunteer typed on sign-up (may differ from account name). */
  display_name: string
  /** Name on the signed-in account — useful cross-reference for admin. */
  account_name: string
  email: string
  phone: string
  signed_up_at: string
}

type EventSignupWithKind = EventSignupRow & {
  slot_kind: 'primary' | 'backup'
}

export type EventRole = {
  id: string
  phase:
    | 'friday_afternoon'
    | 'saturday_morning'
    | 'saturday_afternoon'
    | 'saturday_evening'
  time_label: string
  description: string
  min_count: number
  cap: number
  signups: EventSignupWithKind[]
}

export type JudgeRow = {
  id: string
  first_name: string
  last_name: string
  email: string
  eligibility: string
  detailed_role: string | null
  preferred_time_slots: string[]
  preferred_formats: string[]
  conflicts: string | null
  cancelled_at: string | null
  status: 'pending' | 'approved' | 'backup' | 'declined'
  status_set_at: string | null
  created_at: string
}

type Tab = 'event' | 'judge'

const JUDGE_STATUSES: Array<{
  id: JudgeRow['status']
  label: string
  cls: string
}> = [
  { id: 'pending', label: 'Pending', cls: 'bg-blue-100 text-blue-900' },
  { id: 'approved', label: 'Approved', cls: 'bg-green-100 text-green-900' },
  { id: 'backup', label: 'Backup', cls: 'bg-amber-100 text-amber-900' },
  { id: 'declined', label: 'Declined', cls: 'bg-gray-200 text-gray-800' },
]

export function AdminVolunteersBrowser({
  eventRoles,
  judges,
  judgeNeeds,
}: {
  eventRoles: EventRole[]
  judges: JudgeRow[]
  judgeNeeds: JudgeNeeds
}) {
  const [tab, setTab] = useState<Tab>('event')
  const judgeStatusCounts = JUDGE_STATUSES.reduce(
    (acc, s) => ({ ...acc, [s.id]: judges.filter((j) => j.status === s.id && !j.cancelled_at).length }),
    {} as Record<JudgeRow['status'], number>
  )
  const totalEventSignups = eventRoles.reduce((n, r) => n + r.signups.length, 0)

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-gray-200">
        <TabButton
          active={tab === 'event'}
          onClick={() => setTab('event')}
          count={totalEventSignups}
          label="Event helpers"
        />
        <TabButton
          active={tab === 'judge'}
          onClick={() => setTab('judge')}
          count={judges.filter((j) => !j.cancelled_at).length}
          label="Judges"
        />
      </div>

      {tab === 'event' ? (
        <EventTab roles={eventRoles} />
      ) : (
        <JudgeTab
          judges={judges}
          statusCounts={judgeStatusCounts}
          needs={judgeNeeds}
        />
      )}
    </div>
  )
}

function JudgeNeedsCard({ needs }: { needs: JudgeNeeds }) {
  const committedSignups =
    needs.currentSignups - needs.noPreferencePool.total
  const gap = needs.totalJudgesNeeded - needs.currentSignups
  const shortfall = Math.max(0, gap)

  const rows: Array<{
    label: string
    posters: number | null
    needed: number
    matching: number
    perJudge: string
    eligibility: string
  }> = [
    {
      label: 'Oral (4 time slots)',
      posters: null,
      needed: needs.oral.needed,
      matching: needs.oral.matching,
      perJudge: '2 / slot',
      eligibility: 'Faculty only',
    },
    {
      label: 'Session I posters',
      posters: needs.session1Posters,
      needed: needs.session1.needed,
      matching: needs.session1.matching,
      perJudge: 'max 5',
      eligibility: 'Faculty / advanced',
    },
    {
      label: 'Session II posters',
      posters: needs.session2Posters,
      needed: needs.session2.needed,
      matching: needs.session2.matching,
      perJudge: 'max 5',
      eligibility: 'Faculty / advanced',
    },
    {
      label: 'Undergrad posters',
      posters: needs.undergradPosters,
      needed: needs.undergrad.needed,
      matching: needs.undergrad.matching,
      perJudge: 'max 3',
      eligibility: 'Faculty / advanced / early',
    },
  ]

  return (
    <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-gray-900">
            🧮 Judges needed
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Based on {needs.totalSubmissions} submissions
            {' '}({needs.undergrads} undergrad · {needs.nonUndergrads} other)
            {' · '}assumes 32 oral presenters (16 per session).
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-wide text-gray-500">
            Total judges needed
          </div>
          <div className="text-4xl font-bold text-[#1E4D2B] tabular-nums">
            {needs.totalJudgesNeeded}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="py-1 pr-3">Session</th>
              <th className="py-1 pr-3 text-right">Posters</th>
              <th className="py-1 pr-3 text-right">Needed</th>
              <th className="py-1 pr-3 text-right">Signed up</th>
              <th className="py-1 pr-3 text-right">Gap</th>
              <th className="py-1 pr-3 text-right">Posters / judge</th>
              <th className="py-1 pr-3">Eligibility</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => {
              const rowGap = r.needed - r.matching
              return (
                <tr key={r.label}>
                  <td className="py-1 pr-3 text-gray-900">{r.label}</td>
                  <td className="py-1 pr-3 text-right text-gray-700 tabular-nums">
                    {r.posters == null ? '—' : r.posters}
                  </td>
                  <td className="py-1 pr-3 text-right font-semibold text-gray-900 tabular-nums">
                    {r.needed}
                  </td>
                  <td className="py-1 pr-3 text-right tabular-nums text-gray-900">
                    {r.matching}
                  </td>
                  <td
                    className={`py-1 pr-3 text-right font-semibold tabular-nums ${
                      rowGap > 0
                        ? 'text-amber-800'
                        : r.needed === 0
                          ? 'text-gray-400'
                          : 'text-green-800'
                    }`}
                  >
                    {rowGap > 0 ? `+${rowGap}` : rowGap === 0 ? '0' : rowGap}
                  </td>
                  <td className="py-1 pr-3 text-right text-gray-500">
                    {r.perJudge}
                  </td>
                  <td className="py-1 pr-3 text-gray-700">{r.eligibility}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="text-[11px] text-gray-500 mt-1">
          &ldquo;Signed up&rdquo; counts judges whose eligibility, format, and
          time-slot preferences match the session. Judges may appear in more
          than one row (e.g. a faculty member available for both Session I
          and Session II). Fully-flexible floaters are tracked separately
          below.
        </p>
      </div>

      <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-semibold text-gray-900">
              🎯 No-preference pool: {needs.noPreferencePool.total}
            </span>
            <span className="text-xs text-gray-600 ml-2">
              ({needs.noPreferencePool.faculty} faculty ·{' '}
              {needs.noPreferencePool.advanced} advanced ·{' '}
              {needs.noPreferencePool.early} early)
            </span>
          </div>
          <div className="text-xs text-gray-600">
            Flexible on time + format — assign last to backfill gaps.
          </div>
        </div>
      </div>

      <div
        className={`rounded-md border px-3 py-2 text-sm ${
          shortfall > 0
            ? 'bg-amber-50 border-amber-200 text-amber-900'
            : 'bg-green-50 border-green-200 text-green-900'
        }`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-semibold">
              Signed up total: {needs.currentSignups}
            </span>
            <span className="text-xs ml-2">
              ({committedSignups} committed · {needs.noPreferencePool.total}{' '}
              flexible) — {needs.facultyCount} faculty ·{' '}
              {needs.advancedCount} advanced · {needs.earlyCount} early
            </span>
          </div>
          <div className="font-semibold">
            {shortfall > 0
              ? `Need ${shortfall} more`
              : `Target met (${-gap} over)`}
          </div>
        </div>
      </div>

      <details className="text-xs text-gray-500">
        <summary className="cursor-pointer">How this is calculated</summary>
        <ul className="mt-1 pl-4 list-disc space-y-0.5">
          <li>
            Oral: 2 judges × 4 time slots = 8, faculty only.
          </li>
          <li>
            Posters = total submissions − 32 oral. Undergrad submissions
            always go to the undergrad poster session.
          </li>
          <li>
            Session I / II split: non-undergrads by their session preference.
            &ldquo;No preference&rdquo; split 50/50 across sessions. 16 oral
            slots deducted from each side.
          </li>
          <li>
            Each poster gets 2 judges. Max load: 3 posters per undergrad-session
            judge, 5 posters per Session I/II judge.
          </li>
          <li>
            &ldquo;Signed up&rdquo; per row = active judges whose eligibility
            allows the format, who ticked the matching format, and whose
            time-slot picks overlap that session. Judges who ticked every
            slot AND every eligible format are pulled into the
            no-preference pool instead.
          </li>
        </ul>
      </details>
    </section>
  )
}

function TabButton({
  active,
  onClick,
  count,
  label,
}: {
  active: boolean
  onClick: () => void
  count: number
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-2 text-sm border-b-2 ${
        active
          ? 'border-[#1E4D2B] text-[#1E4D2B] font-semibold'
          : 'border-transparent text-gray-600 hover:text-gray-900'
      }`}
    >
      {label}{' '}
      <span className="ml-1 text-xs text-gray-500">({count})</span>
    </button>
  )
}

// ---------- Event helpers tab ----------
function EventTab({ roles }: { roles: EventRole[] }) {
  const phases: Array<{ id: EventRole['phase']; title: string }> = [
    { id: 'friday_afternoon', title: 'Friday afternoon (January 22)' },
    { id: 'saturday_morning', title: 'Saturday morning' },
    { id: 'saturday_afternoon', title: 'Saturday afternoon' },
    { id: 'saturday_evening', title: 'Saturday evening' },
  ]
  return (
    <div className="space-y-6">
      {phases.map((ph) => {
        const list = roles.filter((r) => r.phase === ph.id)
        if (list.length === 0) return null
        return (
          <div key={ph.id} className="space-y-2">
            <h2 className="text-lg font-semibold text-gray-900">{ph.title}</h2>
            <div className="space-y-2">
              {list.map((r) => (
                <EventRoleCard key={r.id} role={r} />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function EventRoleCard({ role }: { role: EventRole }) {
  const [, startTransition] = useTransition()
  const [pending, setPending] = useState<string | null>(null)

  const handleRemove = (id: string, display: string) => {
    if (!window.confirm(`Remove ${display} from this role?`)) return
    setPending(id)
    startTransition(async () => {
      try {
        await adminRemoveVolunteer(id)
      } finally {
        setPending(null)
      }
    })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-[#1E4D2B] font-semibold">
            {role.time_label}
          </div>
          <div className="text-sm text-gray-800 mt-0.5">{role.description}</div>
        </div>
        <div className="text-right text-xs text-gray-600 whitespace-nowrap">
          {role.signups.length} / {role.cap}
        </div>
      </div>
      {role.signups.length > 0 ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="py-1 pr-2">Slot</th>
              <th className="py-1 pr-2">Name</th>
              <th className="py-1 pr-2">Email</th>
              <th className="py-1 pr-2">Phone</th>
              <th className="py-1 pr-2 w-6"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {role.signups.map((s) => {
              const nameMismatch =
                s.account_name &&
                s.account_name.toLowerCase() !==
                  s.display_name.toLowerCase()
              return (
                <tr key={s.id}>
                  <td className="py-1 pr-2">
                    <span
                      className={`inline-block text-[10px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 ${
                        s.slot_kind === 'primary'
                          ? 'bg-[#1E4D2B] text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {s.slot_kind}
                    </span>
                  </td>
                  <td className="py-1 pr-2 text-gray-900">
                    <div>{s.display_name}</div>
                    {nameMismatch && (
                      <div
                        className="text-[10px] text-gray-500"
                        title="Name on the signed-in account"
                      >
                        acct: {s.account_name}
                      </div>
                    )}
                  </td>
                  <td className="py-1 pr-2 text-gray-700">{s.email}</td>
                  <td className="py-1 pr-2 text-gray-700 tabular-nums">
                    {s.phone}
                  </td>
                  <td className="py-1 pr-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemove(s.id, s.display_name)}
                      disabled={pending === s.id}
                      className="text-xs text-red-700 hover:text-red-900 underline disabled:opacity-50"
                    >
                      remove
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <div className="text-xs text-gray-500 italic">No sign-ups yet.</div>
      )}
    </div>
  )
}

// ---------- Judges tab ----------
function JudgeTab({
  judges,
  statusCounts,
  needs,
}: {
  judges: JudgeRow[]
  statusCounts: Record<JudgeRow['status'], number>
  needs: JudgeNeeds
}) {
  const activeJudges = judges.filter((j) => !j.cancelled_at)
  const cancelledJudges = judges.filter((j) => j.cancelled_at)

  return (
    <div className="space-y-4">
      <JudgeNeedsCard needs={needs} />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {JUDGE_STATUSES.map((s) => (
          <div
            key={s.id}
            className="rounded-md border border-gray-200 bg-white px-3 py-2"
          >
            <div className="text-xs uppercase tracking-wide text-gray-500">
              {s.label}
            </div>
            <div className="text-2xl font-bold text-gray-900 tabular-nums">
              {statusCounts[s.id]}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Role · Eligibility</th>
              <th className="px-3 py-2">Time slots</th>
              <th className="px-3 py-2">Formats</th>
              <th className="px-3 py-2">Conflicts</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {activeJudges.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-6 text-center text-gray-500"
                >
                  No judge sign-ups yet.
                </td>
              </tr>
            )}
            {activeJudges.map((j) => (
              <JudgeTableRow key={j.id} j={j} />
            ))}
          </tbody>
        </table>
      </div>

      {cancelledJudges.length > 0 && (
        <details className="bg-white border border-gray-200 rounded-lg">
          <summary className="px-3 py-2 cursor-pointer text-sm text-gray-700">
            Cancelled sign-ups ({cancelledJudges.length})
          </summary>
          <ul className="divide-y divide-gray-100 text-sm">
            {cancelledJudges.map((j) => (
              <li
                key={j.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-gray-600"
              >
                <span>
                  {j.first_name} {j.last_name}{' '}
                  <span className="text-xs text-gray-500">({j.email})</span>
                </span>
                <span className="text-xs text-gray-500">
                  cancelled {j.cancelled_at?.slice(0, 10)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function JudgeTableRow({ j }: { j: JudgeRow }) {
  const [pending, startTransition] = useTransition()

  const handleStatus = (next: JudgeRow['status']) => {
    startTransition(async () => {
      try {
        await setJudgeStatus(j.id, next)
      } catch (err) {
        console.error(err)
      }
    })
  }

  const statusCls =
    JUDGE_STATUSES.find((s) => s.id === j.status)?.cls ??
    'bg-gray-100 text-gray-800'

  return (
    <tr>
      <td className="px-3 py-2 align-top">
        <div className="font-medium text-gray-900">
          {j.first_name} {j.last_name}
        </div>
        <div className="text-xs text-gray-500">{j.email}</div>
      </td>
      <td className="px-3 py-2 align-top text-gray-700">
        <div>{j.detailed_role ?? ''}</div>
        <div className="text-xs text-gray-500 capitalize">
          {j.eligibility.replace(/_/g, ' ')}
        </div>
      </td>
      <td className="px-3 py-2 align-top text-gray-700 text-xs">
        {j.preferred_time_slots.join(', ') || '—'}
      </td>
      <td className="px-3 py-2 align-top text-gray-700 text-xs">
        {j.preferred_formats.join(', ') || '—'}
      </td>
      <td className="px-3 py-2 align-top text-gray-700 text-xs max-w-xs">
        {j.conflicts || ''}
      </td>
      <td className="px-3 py-2 align-top">
        <div className="flex flex-col gap-1">
          <span
            className={`inline-block text-[10px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 w-max ${statusCls}`}
          >
            {j.status}
          </span>
          <select
            value={j.status}
            onChange={(e) => handleStatus(e.target.value as JudgeRow['status'])}
            disabled={pending}
            className="text-xs rounded border border-gray-300 px-1 py-0.5"
          >
            {JUDGE_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </td>
    </tr>
  )
}
