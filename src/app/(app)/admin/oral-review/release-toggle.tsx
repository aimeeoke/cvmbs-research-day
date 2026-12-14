'use client'

import { useTransition } from 'react'
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { setAssignmentsReleased } from './actions'

type Props = {
  releasedAt: string | null
  /** Admin only. Committee members see the status card but no button. */
  canToggle: boolean
}

export function ReleaseToggle({ releasedAt, canToggle }: Props) {
  const [pending, startTransition] = useTransition()
  const released = !!releasedAt

  const handleToggle = () => {
    const nextRelease = !released
    const confirmMsg = nextRelease
      ? 'Release oral/poster assignments to presenters?\n\n' +
        'Every presenter will immediately see their Oral or Poster\n' +
        'assignment in the portal, and their preferred-format radios\n' +
        'will lock. You can un-release if you need to tweak selections.'
      : 'Un-release assignments?\n\n' +
        'Presenters will stop seeing their assignment and the\n' +
        'preferred-format radios will unlock again.'
    if (!confirm(confirmMsg)) return
    startTransition(async () => {
      try {
        await setAssignmentsReleased(nextRelease)
      } catch (err) {
        console.error('Failed to toggle assignments release', err)
        alert(
          err instanceof Error
            ? err.message
            : 'Could not update assignment release state.'
        )
      }
    })
  }

  return (
    <div
      className={`rounded-md border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
        released
          ? 'bg-green-50 border-green-200'
          : 'bg-gray-50 border-gray-200'
      }`}
    >
      <div className="flex items-start gap-2 min-w-0">
        {released ? (
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-700 mt-0.5" />
        ) : (
          <AlertCircle className="h-5 w-5 flex-shrink-0 text-gray-500 mt-0.5" />
        )}
        <div className="min-w-0">
          <div
            className={`text-sm font-semibold ${
              released ? 'text-green-900' : 'text-gray-900'
            }`}
          >
            {released
              ? 'Assignments released to presenters'
              : 'Assignments not released yet'}
          </div>
          <div
            className={`text-xs ${
              released ? 'text-green-800' : 'text-gray-600'
            }`}
          >
            {released
              ? `Presenters can see Oral/Poster in their portal and preferred-format is locked. Released ${formatReleasedAt(
                  releasedAt
                )}.`
              : 'Presenters still see their preferred-format preference and can edit it.'}
          </div>
        </div>
      </div>
      {canToggle && (
        <button
          type="button"
          onClick={handleToggle}
          disabled={pending}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium border transition-colors ${
            released
              ? 'bg-white text-gray-800 border-gray-300 hover:bg-gray-100'
              : 'bg-[#1E4D2B] text-white border-[#1E4D2B] hover:bg-[#163a21]'
          } disabled:opacity-60`}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          {released ? 'Un-release' : 'Release to presenters'}
        </button>
      )}
    </div>
  )
}

function formatReleasedAt(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
