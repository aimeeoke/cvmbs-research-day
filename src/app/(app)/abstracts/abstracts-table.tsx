'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SubmissionStatus } from '@/lib/types/database'
import { RichTextView } from '@/components/rich-text-view'
import { richTextIsEmpty } from '@/lib/rich-text'
import { RowActions } from './row-actions'

export type AbstractRow = {
  id: string
  title: string
  status: SubmissionStatus
  presenterFirst: string | null
  presenterLast: string | null
  presenterDisplay: string | null
  presenterEmail: string | null
  myRoles: string[]
  editable: boolean
  isSubmitter: boolean
  withdrawalRequestedAt: string | null
  assignedPresentationType: 'Oral' | 'Poster' | null
}

type ColumnId = 'presenter' | 'title' | 'status' | 'format' | 'role' | 'action'

const DEFAULT_WIDTHS: Record<ColumnId, number> = {
  presenter: 180,
  title: 320,
  status: 110,
  format: 90,
  role: 110,
  action: 140,
}

const MIN_WIDTH = 60
const STORAGE_KEY = 'cvmbs-abstracts-column-widths'

export function AbstractsTable({
  rows,
  assignmentsReleased,
}: {
  rows: AbstractRow[]
  assignmentsReleased: boolean
}) {
  const [widths, setWidths] = useState<Record<ColumnId, number>>(DEFAULT_WIDTHS)
  const hydrated = useRef(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<ColumnId, number>>
        // Hydration-safe localStorage read: SSR + first client render use the
        // defaults, then we reconcile from storage after mount.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setWidths((w) => ({ ...w, ...parsed }))
      }
    } catch {
      // ignore corrupt storage
    }
    hydrated.current = true
  }, [])

  useEffect(() => {
    if (!hydrated.current) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(widths))
    } catch {
      // ignore quota errors
    }
  }, [widths])

  const startResize = useCallback(
    (colId: ColumnId, e: React.PointerEvent<HTMLSpanElement>) => {
      e.preventDefault()
      e.stopPropagation()
      const startX = e.clientX
      const startWidth = widths[colId]

      const onMove = (ev: PointerEvent) => {
        const delta = ev.clientX - startX
        const next = Math.max(MIN_WIDTH, startWidth + delta)
        setWidths((w) => ({ ...w, [colId]: next }))
      }
      const onUp = () => {
        document.removeEventListener('pointermove', onMove)
        document.removeEventListener('pointerup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', onUp)
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
    },
    [widths]
  )

  const resetWidths = () => setWidths(DEFAULT_WIDTHS)

  const totalWidth =
    widths.presenter +
    widths.title +
    widths.status +
    (assignmentsReleased ? widths.format : 0) +
    widths.role +
    widths.action

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={resetWidths}
          className="text-xs text-gray-500 hover:text-[#1E4D2B] hover:underline"
          title="Reset column widths to defaults"
        >
          Reset column widths
        </button>
      </div>
      <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl shadow-sm">
        <table
          className="text-sm"
          style={{ tableLayout: 'fixed', width: totalWidth }}
        >
          <colgroup>
            <col style={{ width: widths.presenter }} />
            <col style={{ width: widths.title }} />
            <col style={{ width: widths.status }} />
            {assignmentsReleased && <col style={{ width: widths.format }} />}
            <col style={{ width: widths.role }} />
            <col style={{ width: widths.action }} />
          </colgroup>
          <thead className="bg-gray-50 text-gray-700 text-xs uppercase tracking-wide">
            <tr>
              <ResizableHeader onResize={(e) => startResize('presenter', e)}>
                Presenter
              </ResizableHeader>
              <ResizableHeader onResize={(e) => startResize('title', e)}>
                Title
              </ResizableHeader>
              <ResizableHeader onResize={(e) => startResize('status', e)}>
                Status
              </ResizableHeader>
              {assignmentsReleased && (
                <ResizableHeader onResize={(e) => startResize('format', e)}>
                  Format
                </ResizableHeader>
              )}
              <ResizableHeader onResize={(e) => startResize('role', e)}>
                My role
              </ResizableHeader>
              <th className="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 align-top break-words">
                  <div className="font-medium text-gray-900">
                    {r.presenterFirst || r.presenterLast ? (
                      `${r.presenterFirst ?? ''} ${r.presenterLast ?? ''}`.trim()
                    ) : r.presenterDisplay ? (
                      r.presenterDisplay
                    ) : (
                      <em className="text-gray-400">Not set</em>
                    )}
                  </div>
                  {r.presenterEmail && (
                    <div className="text-xs text-gray-500 break-all">
                      {r.presenterEmail}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 align-top text-gray-800 break-words">
                  {richTextIsEmpty(r.title) ? (
                    <em className="text-gray-400">Untitled draft</em>
                  ) : (
                    <RichTextView html={r.title} inline />
                  )}
                </td>
                <td className="px-4 py-3 align-top">
                  <StatusPill status={r.status} />
                  {r.withdrawalRequestedAt && r.status !== 'withdrawn' && (
                    <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-medium">
                      Withdrawal requested
                    </div>
                  )}
                </td>
                {assignmentsReleased && (
                  <td className="px-4 py-3 align-top">
                    {r.assignedPresentationType ? (
                      <FormatPill format={r.assignedPresentationType} />
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                )}
                <td className="px-4 py-3 align-top">
                  <div className="flex flex-wrap gap-1">
                    {r.myRoles.map((role) => (
                      <span
                        key={role}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-gray-100 text-gray-800 text-xs font-medium"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 align-top text-right">
                  <RowActions
                    submissionId={r.id}
                    status={r.status}
                    editable={r.editable}
                    isSubmitter={r.isSubmitter}
                    withdrawalRequestedAt={r.withdrawalRequestedAt}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ResizableHeader({
  children,
  onResize,
}: {
  children: React.ReactNode
  onResize: (e: React.PointerEvent<HTMLSpanElement>) => void
}) {
  return (
    <th className="relative px-4 py-3 text-left font-semibold select-none">
      {children}
      <span
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize column"
        onPointerDown={onResize}
        className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize bg-transparent hover:bg-[#1E4D2B]/40 active:bg-[#1E4D2B]"
      />
    </th>
  )
}

function FormatPill({ format }: { format: 'Oral' | 'Poster' }) {
  const tone =
    format === 'Oral'
      ? 'bg-[#1E4D2B] text-white'
      : 'bg-blue-100 text-blue-900'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${tone}`}
    >
      {format}
    </span>
  )
}

function StatusPill({ status }: { status: SubmissionStatus }) {
  const tone =
    status === 'draft'
      ? 'bg-gray-100 text-gray-700'
      : status === 'submitted'
        ? 'bg-blue-100 text-blue-800'
        : status === 'finalized'
          ? 'bg-[#1E4D2B] text-white'
          : 'bg-red-100 text-red-800'
  const label =
    status === 'draft'
      ? 'Draft saved'
      : status === 'submitted'
        ? 'Submitted'
        : status === 'finalized'
          ? 'Finalized'
          : 'Withdrawn'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${tone}`}>
      {label}
    </span>
  )
}
