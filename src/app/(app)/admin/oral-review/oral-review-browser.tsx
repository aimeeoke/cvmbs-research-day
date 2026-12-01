'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { RichTextView } from '@/components/rich-text-view'
import { toggleOralSelection } from './actions'

export type OralCandidate = {
  id: string
  presenter_name: string
  classification: string | null
  department_name: string | null
  program: string | null
  title: string
  research_type: string | null
  research_stage: string | null
  session_preference: string | null
  preferred_presentation_type: string | null
  previously_presented: boolean | null
  previous_format: string | null
  presenter_previous_rd_count: number | null
  mentors: string[]
}

const ORAL_CAPACITY = 32
const SESSION_CAPACITY = 16 // 2 rooms × 8 per session

// Science-category buckets (same derivation the committee CSV uses).
type ScienceBucket = 'Basic' | 'Clinical' | 'Translational' | 'Other' | 'Unknown'
const SCIENCE_ROWS: ScienceBucket[] = ['Basic', 'Clinical', 'Translational', 'Other']

function scienceCategory(researchType: string | null): ScienceBucket {
  switch (researchType) {
    case 'Foundational Research':
      return 'Basic'
    case 'Translational Research':
      return 'Translational'
    case 'Veterinary Clinical Research':
      return 'Clinical'
    case 'Social Sciences/Pedagogy Research':
      return 'Other'
    default:
      return 'Unknown'
  }
}

type Stage = 'Early' | 'Advanced' | 'Unknown'
function researchStage(stage: string | null): Stage {
  if (stage === 'Early' || stage === 'Advanced') return stage
  return 'Unknown'
}

// Short label for the session-preference column.
function sessionPrefLabel(v: string | null): string {
  if (v === 'Early') return 'Early (11:30–1:30)'
  if (v === 'Late') return 'Late (1:45–3:45)'
  return v ?? ''
}

// Prior-RD badge: "First-time oral" (green), "Prev poster × N" (gray),
// or empty when the presenter didn't answer.
function priorRdBadge(c: OralCandidate): { label: string; tone: string } {
  if (c.previously_presented === null || c.previously_presented === undefined) {
    return { label: '—', tone: 'text-gray-400' }
  }
  if (!c.previously_presented) {
    return {
      label: 'First-time oral',
      tone: 'bg-green-100 text-green-900',
    }
  }
  if (c.previous_format === 'Poster') {
    const n = c.presenter_previous_rd_count
    const count = n === null || n === undefined ? '' : ` × ${n >= 4 ? '4+' : n}`
    return {
      label: `Prev poster${count}`,
      tone: 'bg-gray-100 text-gray-800',
    }
  }
  return { label: 'Prev presenter', tone: 'bg-gray-100 text-gray-800' }
}

// --- Column config -----------------------------------------------------

type ColumnId =
  | 'checkbox'
  | 'presenter'
  | 'classification'
  | 'dept'
  | 'type_stage'
  | 'session_pref'
  | 'prior_rd'
  | 'title'
  | 'mentors'

type ColumnDef = {
  id: ColumnId
  label: string
  defaultWidth: number
  minWidth: number
}

const COLUMNS: ColumnDef[] = [
  { id: 'checkbox', label: '', defaultWidth: 36, minWidth: 36 },
  { id: 'presenter', label: 'Presenter', defaultWidth: 200, minWidth: 90 },
  { id: 'classification', label: 'Classification', defaultWidth: 140, minWidth: 80 },
  { id: 'dept', label: 'Dept / Program', defaultWidth: 160, minWidth: 90 },
  { id: 'type_stage', label: 'Type · Stage', defaultWidth: 140, minWidth: 90 },
  { id: 'session_pref', label: 'Session pref', defaultWidth: 150, minWidth: 90 },
  { id: 'prior_rd', label: 'Prior RD', defaultWidth: 140, minWidth: 90 },
  { id: 'title', label: 'Title', defaultWidth: 340, minWidth: 140 },
  { id: 'mentors', label: 'Mentor(s)', defaultWidth: 240, minWidth: 120 },
]

const DEFAULT_WIDTHS: Record<ColumnId, number> = Object.fromEntries(
  COLUMNS.map((c) => [c.id, c.defaultWidth])
) as Record<ColumnId, number>

const STORAGE_KEY = 'oralReviewColWidths.v1'

// -----------------------------------------------------------------------

export function OralReviewBrowser({
  candidates,
  initialSelectedIds,
}: {
  candidates: OralCandidate[]
  initialSelectedIds: string[]
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initialSelectedIds)
  )
  const [pending, setPending] = useState<Set<string>>(new Set())
  const [, startTransition] = useTransition()

  // Resizable column widths — persisted to localStorage so each reviewer
  // keeps their layout across sessions on the same browser.
  const [widths, setWidths] = useState<Record<ColumnId, number>>(DEFAULT_WIDTHS)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<ColumnId, number>>
        setWidths((prev) => ({ ...prev, ...parsed }))
      }
    } catch {
      // ignore — fall back to defaults
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(widths))
    } catch {
      // ignore
    }
  }, [widths, hydrated])

  const dragRef = useRef<{
    id: ColumnId
    startX: number
    startWidth: number
    minWidth: number
  } | null>(null)

  const handleDragStart = useCallback(
    (col: ColumnDef) => (e: React.MouseEvent) => {
      e.preventDefault()
      dragRef.current = {
        id: col.id,
        startX: e.clientX,
        startWidth: widths[col.id] ?? col.defaultWidth,
        minWidth: col.minWidth,
      }
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'

      const onMove = (ev: MouseEvent) => {
        const d = dragRef.current
        if (!d) return
        const next = Math.max(d.minWidth, d.startWidth + (ev.clientX - d.startX))
        setWidths((prev) => ({ ...prev, [d.id]: next }))
      }
      const onUp = () => {
        dragRef.current = null
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
      }
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [widths]
  )

  const resetWidths = () => setWidths(DEFAULT_WIDTHS)

  // --- Selection math -------------------------------------------------
  const byId = useMemo(() => {
    const m = new Map<string, OralCandidate>()
    for (const c of candidates) m.set(c.id, c)
    return m
  }, [candidates])

  const selectedCandidates = useMemo(
    () => Array.from(selected).map((id) => byId.get(id)).filter(Boolean) as OralCandidate[],
    [selected, byId]
  )

  const summary = useMemo(() => {
    // science × stage cross-tab
    const matrix: Record<ScienceBucket, { Early: number; Advanced: number; Unknown: number; total: number }> = {
      Basic: { Early: 0, Advanced: 0, Unknown: 0, total: 0 },
      Clinical: { Early: 0, Advanced: 0, Unknown: 0, total: 0 },
      Translational: { Early: 0, Advanced: 0, Unknown: 0, total: 0 },
      Other: { Early: 0, Advanced: 0, Unknown: 0, total: 0 },
      Unknown: { Early: 0, Advanced: 0, Unknown: 0, total: 0 },
    }
    const session = { Early: 0, Late: 0, 'No preference': 0, Unknown: 0 }
    let oralOnly = 0
    for (const c of selectedCandidates) {
      const sci = scienceCategory(c.research_type)
      const st = researchStage(c.research_stage)
      matrix[sci][st]++
      matrix[sci].total++

      const sp = (c.session_preference ?? 'Unknown') as keyof typeof session
      if (sp === 'Early' || sp === 'Late' || sp === 'No preference')
        session[sp]++
      else session.Unknown++

      if (c.preferred_presentation_type === 'Oral only') oralOnly++
    }
    return { matrix, session, total: selectedCandidates.length, oralOnly }
  }, [selectedCandidates])

  const totalOver = summary.total > ORAL_CAPACITY
  const earlyOver = summary.session.Early > SESSION_CAPACITY
  const lateOver = summary.session.Late > SESSION_CAPACITY

  const handleToggle = (id: string) => {
    const nextSelected = !selected.has(id)
    setSelected((prev) => {
      const next = new Set(prev)
      if (nextSelected) next.add(id)
      else next.delete(id)
      return next
    })
    setPending((prev) => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
    startTransition(async () => {
      try {
        await toggleOralSelection(id, nextSelected)
      } catch (err) {
        setSelected((prev) => {
          const next = new Set(prev)
          if (nextSelected) next.delete(id)
          else next.add(id)
          return next
        })
        console.error('Failed to toggle oral selection', err)
      } finally {
        setPending((prev) => {
          const next = new Set(prev)
          next.delete(id)
          return next
        })
      }
    })
  }

  return (
    <div className="space-y-4">
      {/* Sticky live summary */}
      <section className="sticky top-0 z-10 bg-white border border-gray-200 rounded-lg shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="text-xs uppercase tracking-wide text-gray-500">
              Selected for oral
            </span>
            <div
              className={`text-3xl font-bold ${
                totalOver ? 'text-red-700' : 'text-[#1E4D2B]'
              }`}
            >
              {summary.total}
              <span className="text-lg font-normal text-gray-500">
                {' '}
                / {ORAL_CAPACITY}
              </span>
              {summary.oralOnly > 0 && (
                <span className="ml-3 align-middle inline-flex items-center rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-xs font-semibold">
                  {summary.oralOnly} marked &ldquo;Oral only&rdquo;
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {totalOver && (
              <div className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-900 font-medium">
                Over capacity by {summary.total - ORAL_CAPACITY}
              </div>
            )}
            <button
              type="button"
              onClick={resetWidths}
              className="text-xs text-gray-600 hover:text-gray-900 underline"
              title="Reset column widths to defaults"
            >
              Reset column widths
            </button>
          </div>
        </div>

        {/* Science × Stage matrix + session capacity blocks */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-sm">
          <div className="lg:col-span-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
            <div className="flex items-baseline justify-between">
              <div className="text-xs uppercase tracking-wide text-gray-500">
                Science category × research stage
              </div>
              <div className="text-[11px] text-gray-500">
                target ~ 50 / 25 / 25 across categories, mix of stages per session
              </div>
            </div>
            <table className="mt-1 w-full text-xs">
              <thead>
                <tr className="text-gray-500">
                  <th className="text-left font-normal py-0.5">Category</th>
                  <th className="text-right font-normal py-0.5 px-2">Early</th>
                  <th className="text-right font-normal py-0.5 px-2">Advanced</th>
                  <th className="text-right font-normal py-0.5 px-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {SCIENCE_ROWS.map((cat) => {
                  const row = summary.matrix[cat]
                  const unk = row.Unknown
                  return (
                    <tr key={cat} className="border-t border-gray-200">
                      <td className="py-1 text-gray-700">{cat}</td>
                      <td className="py-1 px-2 text-right font-semibold text-gray-900 tabular-nums">
                        {row.Early}
                      </td>
                      <td className="py-1 px-2 text-right font-semibold text-gray-900 tabular-nums">
                        {row.Advanced}
                      </td>
                      <td className="py-1 px-2 text-right font-semibold text-gray-900 tabular-nums">
                        {row.total}
                        {unk > 0 && (
                          <span className="ml-1 text-[10px] text-gray-500">
                            ({unk}?)
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {summary.matrix.Unknown.total > 0 && (
                  <tr className="border-t border-gray-200">
                    <td className="py-1 text-gray-500 italic">
                      (no type set)
                    </td>
                    <td className="py-1 px-2 text-right text-gray-700 tabular-nums">
                      {summary.matrix.Unknown.Early}
                    </td>
                    <td className="py-1 px-2 text-right text-gray-700 tabular-nums">
                      {summary.matrix.Unknown.Advanced}
                    </td>
                    <td className="py-1 px-2 text-right text-gray-700 tabular-nums">
                      {summary.matrix.Unknown.total}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
            <SessionCapBlock
              title="Early preference"
              count={summary.session.Early}
              capacity={SESSION_CAPACITY}
              over={earlyOver}
            />
            <SessionCapBlock
              title="Late preference"
              count={summary.session.Late}
              capacity={SESSION_CAPACITY}
              over={lateOver}
            />
          </div>
        </div>

        {(earlyOver || lateOver) && (
          <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-900">
            {earlyOver && (
              <div>
                Early-preference count exceeds the 16-slot session cap —{' '}
                {summary.session.Early - SESSION_CAPACITY} presenter
                {summary.session.Early - SESSION_CAPACITY === 1 ? '' : 's'}{' '}
                will have to flip to Late.
              </div>
            )}
            {lateOver && (
              <div>
                Late-preference count exceeds the 16-slot session cap —{' '}
                {summary.session.Late - SESSION_CAPACITY} presenter
                {summary.session.Late - SESSION_CAPACITY === 1 ? '' : 's'}{' '}
                will have to flip to Early.
              </div>
            )}
          </div>
        )}
      </section>

      {/* Candidates table — resizable columns */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table
            className="text-sm"
            style={{ tableLayout: 'fixed', width: 'max-content' }}
          >
            <colgroup>
              {COLUMNS.map((col) => (
                <col
                  key={col.id}
                  style={{
                    width: `${widths[col.id] ?? col.defaultWidth}px`,
                  }}
                />
              ))}
            </colgroup>
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
              <tr>
                {COLUMNS.map((col, i) => {
                  const isLast = i === COLUMNS.length - 1
                  return (
                    <th
                      key={col.id}
                      className={`relative px-3 py-2 select-none border-t border-b border-gray-300 ${
                        i === 0 ? 'border-l' : ''
                      } ${isLast ? 'border-r' : 'border-r border-gray-300'}`}
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {col.label}
                      {!isLast && (
                        <span
                          role="separator"
                          aria-label={`Resize ${col.label || 'column'} column`}
                          onMouseDown={handleDragStart(col)}
                          className="absolute top-0 -right-0.5 h-full w-2 cursor-col-resize hover:bg-[#1E4D2B]/40"
                        />
                      )}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {candidates.length === 0 && (
                <tr>
                  <td
                    colSpan={COLUMNS.length}
                    className="px-3 py-8 text-center text-gray-500"
                  >
                    No candidates match the oral-review filter yet. Candidates
                    appear here once someone submits with Preferred format of
                    &ldquo;Oral only&rdquo; or &ldquo;Prefer oral&rdquo; and
                    isn&apos;t an undergrad, Research Staff member, or prior
                    oral presenter.
                  </td>
                </tr>
              )}
              {candidates.map((c) => {
                const isSelected = selected.has(c.id)
                const isPending = pending.has(c.id)
                const badge = priorRdBadge(c)
                const deptOrProgram = c.department_name ?? c.program ?? ''
                const isOralOnly = c.preferred_presentation_type === 'Oral only'
                return (
                  <tr
                    key={c.id}
                    className={
                      isSelected ? 'bg-[#f0f8f2]' : 'hover:bg-gray-50'
                    }
                  >
                    <td className="px-3 py-2 align-top">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={isPending}
                        onChange={() => handleToggle(c.id)}
                        aria-label={`Select ${c.presenter_name} for oral`}
                      />
                    </td>
                    <td className="px-3 py-2 align-top font-medium text-gray-900 break-words">
                      <div>{c.presenter_name}</div>
                      {isOralOnly && (
                        <span className="mt-0.5 inline-block rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                          Oral only
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top text-gray-700 break-words">
                      {c.classification ?? ''}
                    </td>
                    <td className="px-3 py-2 align-top text-gray-700 break-words">
                      {deptOrProgram}
                    </td>
                    <td className="px-3 py-2 align-top text-gray-700 break-words">
                      <div>{scienceCategory(c.research_type)}</div>
                      <div className="text-xs text-gray-500">
                        {c.research_stage ?? ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 align-top text-gray-700 break-words">
                      {sessionPrefLabel(c.session_preference)}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${badge.tone}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2 align-top text-gray-800 break-words">
                      <RichTextView html={c.title} inline />
                    </td>
                    <td className="px-3 py-2 align-top text-gray-700 text-xs break-words">
                      {c.mentors.join('; ')}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="px-3 py-2 text-[11px] text-gray-500 border-t border-gray-100 bg-gray-50">
          Tip: drag the right edge of any column header to resize it. Widths
          are saved in this browser.
        </div>
      </div>
    </div>
  )
}

function SessionCapBlock({
  title,
  count,
  capacity,
  over,
}: {
  title: string
  count: number
  capacity: number
  over: boolean
}) {
  return (
    <div
      className={`rounded-md border px-3 py-2 ${
        over ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-200'
      }`}
    >
      <div className="text-xs uppercase tracking-wide text-gray-500">
        {title}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="text-gray-700 text-xs">Selected</span>
        <span
          className={`font-semibold tabular-nums ${over ? 'text-red-700' : 'text-gray-900'}`}
        >
          {count}
          <span className="text-xs font-normal text-gray-500"> / {capacity}</span>
        </span>
      </div>
    </div>
  )
}
