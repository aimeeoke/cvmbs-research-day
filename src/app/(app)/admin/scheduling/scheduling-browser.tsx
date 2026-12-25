'use client'

import { useMemo, useState, useTransition } from 'react'
import { Check, Loader2, Search } from 'lucide-react'
import {
  ORAL_SESSIONS,
  POSTER_SESSIONS,
  sessionOptionsForFormat,
  timeForSession,
} from '@/lib/presentation-schedule'
import { richTextToPlainText } from '@/lib/rich-text'
import { updatePresentationAssignment } from './actions'

export type ScheduleRow = {
  id: string
  presenter_name: string | null
  title: string
  session_preference: string | null
  classification: string | null
  assigned_format: 'Oral' | 'Poster' | null
  assigned_session: string | null
  presentation_number: string | null
}

type FormatFilter = 'all' | 'oral' | 'poster' | 'unassigned'

export function SchedulingBrowser({ rows }: { rows: ScheduleRow[] }) {
  const [query, setQuery] = useState('')
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (formatFilter === 'oral' && r.assigned_format !== 'Oral') return false
      if (formatFilter === 'poster' && r.assigned_format !== 'Poster')
        return false
      if (formatFilter === 'unassigned' && r.assigned_format !== null)
        return false
      if (!q) return true
      const hay = [
        r.presenter_name ?? '',
        richTextToPlainText(r.title),
        r.session_preference ?? '',
        r.classification ?? '',
        r.assigned_session ?? '',
        r.presentation_number ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [rows, query, formatFilter])

  const counts = useMemo(() => {
    let unassignedFormat = 0
    let unscheduledInBucket = 0
    const bySession = new Map<string, number>()
    const bumpSession = (name: string) =>
      bySession.set(name, (bySession.get(name) ?? 0) + 1)

    for (const r of rows) {
      if (r.assigned_format === null) {
        unassignedFormat++
        continue
      }
      if (r.assigned_session) {
        bumpSession(r.assigned_session)
      } else {
        unscheduledInBucket++
      }
    }
    return {
      total: rows.length,
      unassignedFormat,
      unscheduledInBucket,
      bySession,
    }
  }, [rows])

  return (
    <div className="space-y-4">
      <SessionTally
        total={counts.total}
        unassignedFormat={counts.unassignedFormat}
        unscheduledInBucket={counts.unscheduledInBucket}
        bySession={counts.bySession}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[16rem]">
          <Search
            className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search presenter, title, preference, session, or #…"
            className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B]"
          />
        </div>
        <select
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value as FormatFilter)}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B]"
        >
          <option value="all">All formats</option>
          <option value="oral">Oral only</option>
          <option value="poster">Poster only</option>
          <option value="unassigned">No assignment yet</option>
        </select>
      </div>

      {counts.unassignedFormat > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {counts.unassignedFormat} submission
          {counts.unassignedFormat === 1 ? '' : 's'}{' '}
          {counts.unassignedFormat === 1 ? 'does not' : 'do not'} have an
          Oral/Poster assignment yet. Finish oral review in{' '}
          <a
            href="/admin/oral-review"
            className="font-semibold underline hover:text-amber-950"
          >
            Oral review
          </a>{' '}
          and release before scheduling those rows.
        </div>
      )}

      <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl shadow-sm">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="bg-gray-50 text-gray-700 text-xs uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Presenter</th>
              <th className="px-3 py-2 text-left font-semibold">
                Time preference
              </th>
              <th className="px-3 py-2 text-left font-semibold">Format</th>
              <th className="px-3 py-2 text-left font-semibold">Session</th>
              <th className="px-3 py-2 text-left font-semibold">Time</th>
              <th className="px-3 py-2 text-left font-semibold">
                Presentation #
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.map((r) => (
              <ScheduleTableRow key={r.id} row={r} />
            ))}
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-6 text-center text-sm text-gray-500 italic"
                >
                  No submissions match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ScheduleTableRow({ row }: { row: ScheduleRow }) {
  const [session, setSession] = useState<string>(row.assigned_session ?? '')
  const [number, setNumber] = useState<string>(row.presentation_number ?? '')
  const [status, setStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle')
  const [, startTransition] = useTransition()

  const options = sessionOptionsForFormat(row.assigned_format)
  const derivedTime = timeForSession(session || null)

  const save = (patch: {
    assigned_session?: string | null
    presentation_number?: string | null
  }) => {
    setStatus('saving')
    startTransition(async () => {
      try {
        await updatePresentationAssignment(row.id, patch)
        setStatus('saved')
        // Fade the checkmark after a moment so it doesn't linger.
        setTimeout(() => setStatus('idle'), 1500)
      } catch (err) {
        console.error('schedule save failed', err)
        setStatus('error')
      }
    })
  }

  const onSessionChange = (next: string) => {
    setSession(next)
    save({ assigned_session: next })
  }

  const onNumberBlur = () => {
    const trimmed = number.trim()
    if ((row.presentation_number ?? '') === trimmed) return
    save({ presentation_number: trimmed })
  }

  const titleText = richTextToPlainText(row.title).trim()

  return (
    <tr className="hover:bg-gray-50 align-top">
      <td
        className="px-3 py-2 font-medium text-gray-900 whitespace-nowrap"
        title={titleText || undefined}
      >
        {row.presenter_name ?? (
          <em className="text-gray-400">No presenter</em>
        )}
      </td>
      <td className="px-3 py-2">
        <PreferenceCell
          preference={row.session_preference}
          classification={row.classification}
        />
      </td>
      <td className="px-3 py-2">
        {row.assigned_format === 'Oral' ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#1E4D2B] text-white text-xs font-semibold">
            Oral
          </span>
        ) : row.assigned_format === 'Poster' ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-100 text-blue-900 text-xs font-semibold">
            Poster
          </span>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-semibold">
            Not assigned
          </span>
        )}
      </td>
      <td className="px-3 py-2">
        <select
          value={session}
          onChange={(e) => onSessionChange(e.target.value)}
          disabled={row.assigned_format === null}
          className="px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B] disabled:bg-gray-100 disabled:cursor-not-allowed"
        >
          <option value="">— Unscheduled —</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
          {/* If the current value isn't in the known options (manual DB tweak
              or free-text legacy value), keep it selectable so we don't
              silently drop it on next save. */}
          {session && !options.includes(session) && (
            <option value={session}>{session} (custom)</option>
          )}
        </select>
      </td>
      <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
        {derivedTime ? (
          derivedTime
        ) : (
          <span className="text-gray-400 italic">—</span>
        )}
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            onBlur={onNumberBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            placeholder="e.g. 1A-3"
            className="w-28 px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B]"
          />
          <SaveStatus status={status} />
        </div>
      </td>
    </tr>
  )
}

function PreferenceCell({
  preference,
  classification,
}: {
  preference: string | null
  classification: string | null
}) {
  // Undergrads always present in the undergrad poster session regardless of
  // what they picked — surface that explicitly so admins don't second-guess.
  if (classification === 'Undergraduate Student') {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="inline-flex items-center px-2 py-0.5 rounded bg-purple-100 text-purple-900 text-xs font-semibold w-max">
          Undergrad poster
        </span>
        {preference && preference !== 'Undergraduate poster' && (
          <span className="text-[11px] text-gray-500">
            picked: {preference}
          </span>
        )}
      </div>
    )
  }

  const p = preference ?? 'No preference'
  const styles: Record<string, string> = {
    Early: 'bg-emerald-100 text-emerald-900',
    Late: 'bg-indigo-100 text-indigo-900',
    'No preference': 'bg-gray-100 text-gray-700',
    'Undergraduate poster': 'bg-purple-100 text-purple-900',
  }
  const cls = styles[p] ?? 'bg-gray-100 text-gray-700'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${cls}`}
    >
      {p}
    </span>
  )
}

function SaveStatus({
  status,
}: {
  status: 'idle' | 'saving' | 'saved' | 'error'
}) {
  if (status === 'saving') {
    return <Loader2 className="h-4 w-4 animate-spin text-gray-400" aria-label="Saving" />
  }
  if (status === 'saved') {
    return <Check className="h-4 w-4 text-green-600" aria-label="Saved" />
  }
  if (status === 'error') {
    return (
      <span className="text-xs text-red-700" title="Save failed — try again">
        !
      </span>
    )
  }
  return <span className="w-4" aria-hidden="true" />
}

/**
 * Per-session tally grouped by time block so the admin can spot imbalance
 * between Session I and Session II at a glance. Oral talks and the
 * time-matched poster bucket sit in the same block so the three parallel
 * rooms are visible side-by-side.
 */
function SessionTally({
  total,
  unassignedFormat,
  unscheduledInBucket,
  bySession,
}: {
  total: number
  unassignedFormat: number
  unscheduledInBucket: number
  bySession: Map<string, number>
}) {
  const BLOCKS: Array<{
    title: string
    time: string
    items: Array<{ label: string; session: string; tone: 'oral' | 'poster' }>
  }> = [
    {
      title: 'Undergraduate',
      time: timeForSession('Undergraduate') ?? '',
      items: [
        { label: 'Poster', session: 'Undergraduate', tone: 'poster' },
      ],
    },
    {
      title: 'Session I',
      time: timeForSession('Session I') ?? '',
      items: [
        {
          label: 'Oral · Boardroom',
          session: 'Session I - Boardroom',
          tone: 'oral',
        },
        {
          label: 'Oral · Auditorium',
          session: 'Session I - Auditorium',
          tone: 'oral',
        },
        { label: 'Poster', session: 'Session I', tone: 'poster' },
      ],
    },
    {
      title: 'Session II',
      time: timeForSession('Session II') ?? '',
      items: [
        {
          label: 'Oral · Boardroom',
          session: 'Session II - Boardroom',
          tone: 'oral',
        },
        {
          label: 'Oral · Auditorium',
          session: 'Session II - Auditorium',
          tone: 'oral',
        },
        { label: 'Poster', session: 'Session II', tone: 'poster' },
      ],
    },
  ]

  // Any session name that landed in the data but isn't in the canonical
  // block list — surface it so legacy / free-text values don't silently
  // disappear from the tally.
  const KNOWN = new Set<string>([
    ...POSTER_SESSIONS,
    ...ORAL_SESSIONS,
  ])
  const others: Array<[string, number]> = []
  for (const [name, count] of bySession) {
    if (!KNOWN.has(name)) others.push([name, count])
  }

  const scheduled = Array.from(bySession.values()).reduce(
    (sum, n) => sum + n,
    0
  )

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">
          📊 Assigned by session
        </h2>
        <div className="text-xs text-gray-500">
          <span className="font-semibold text-gray-900">{total}</span> total ·{' '}
          <span className="font-semibold text-gray-900">{scheduled}</span> in a
          session
          {unscheduledInBucket > 0 && (
            <>
              {' '}
              ·{' '}
              <span className="font-semibold text-amber-700">
                {unscheduledInBucket}
              </span>{' '}
              assigned format but no session
            </>
          )}
          {unassignedFormat > 0 && (
            <>
              {' '}
              ·{' '}
              <span className="font-semibold text-amber-700">
                {unassignedFormat}
              </span>{' '}
              no format yet
            </>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {BLOCKS.map((block) => {
          const blockTotal = block.items.reduce(
            (sum, it) => sum + (bySession.get(it.session) ?? 0),
            0
          )
          return (
            <div
              key={block.title}
              className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    {block.title}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    {block.time}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-wide text-gray-500">
                    Block
                  </div>
                  <div className="text-xl font-bold tabular-nums text-gray-900">
                    {blockTotal}
                  </div>
                </div>
              </div>
              <ul className="space-y-1">
                {block.items.map((it) => {
                  const n = bySession.get(it.session) ?? 0
                  const tone =
                    it.tone === 'oral'
                      ? 'bg-[#1E4D2B] text-white'
                      : 'bg-blue-100 text-blue-900'
                  return (
                    <li
                      key={it.session}
                      className="flex items-center justify-between gap-2"
                    >
                      <span
                        className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold ${tone}`}
                      >
                        {it.label}
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-gray-900">
                        {n}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
      {others.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span className="font-semibold">Unexpected session values:</span>{' '}
          {others
            .map(([name, count]) => `${name} (${count})`)
            .join(' · ')}
        </div>
      )}
    </section>
  )
}
