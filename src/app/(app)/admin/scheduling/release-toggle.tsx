'use client'

import { useTransition } from 'react'
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { setScheduleReleased } from './actions'

export function ReleaseToggle({ releasedAt }: { releasedAt: string | null }) {
  const [pending, startTransition] = useTransition()
  const released = !!releasedAt

  const handleToggle = () => {
    const nextRelease = !released
    const confirmMsg = nextRelease
      ? 'Release the schedule to presenters?\n\n' +
        'Every presenter whose session/time/number is filled in will\n' +
        'immediately see those values in their Presentation details.\n' +
        'Half-filled rows still show "To be announced". You can\n' +
        'un-release if you need to tweak things.'
      : 'Un-release the schedule?\n\n' +
        'Presenters will go back to seeing "To be announced" for\n' +
        'every scheduling field.'
    if (!confirm(confirmMsg)) return
    startTransition(async () => {
      try {
        await setScheduleReleased(nextRelease)
      } catch (err) {
        console.error('Failed to toggle schedule release', err)
        alert(
          err instanceof Error
            ? err.message
            : 'Could not update schedule release state.'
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
              ? 'Schedule released to presenters'
              : 'Schedule not released yet'}
          </div>
          <div
            className={`text-xs ${
              released ? 'text-green-800' : 'text-gray-600'
            }`}
          >
            {released
              ? `Presenters see their session, time, and presentation # in Presentation details. Released ${formatReleasedAt(
                  releasedAt
                )}.`
              : 'Keep filling in assignments below. Presenters still see "To be announced" until you release.'}
          </div>
        </div>
      </div>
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
