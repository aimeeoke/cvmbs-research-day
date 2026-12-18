'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Loader2 } from 'lucide-react'

export function ImpersonationBanner({
  impersonatedName,
  impersonatedEmail,
  impersonatedRoles,
  returnToName,
}: {
  impersonatedName: string
  impersonatedEmail: string
  impersonatedRoles: string[]
  returnToName: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const stop = () => {
    setError(null)
    startTransition(async () => {
      try {
        const r = await fetch('/api/dev-tools/impersonate', { method: 'DELETE' })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        router.refresh()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to stop impersonation.')
      }
    })
  }

  return (
    <div className="sticky top-0 z-50 bg-amber-500 border-b-2 border-amber-700 shadow-md">
      <div className="max-w-6xl mx-auto px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <AlertTriangle className="h-5 w-5 flex-shrink-0 text-amber-950" />
        <div className="flex-1 min-w-0 text-sm text-amber-950">
          <strong>Impersonation Mode:</strong> Viewing as{' '}
          <strong>{impersonatedName}</strong>
          {impersonatedEmail && (
            <span className="opacity-80"> ({impersonatedEmail})</span>
          )}
          {impersonatedRoles.length > 0 && (
            <span className="opacity-75"> · {impersonatedRoles.join(', ')}</span>
          )}
          <div className="text-xs opacity-90 mt-0.5">
            Writes still execute under your admin identity. Use for viewing /
            UI testing only unless you intentionally want to save as yourself.
          </div>
        </div>
        <button
          type="button"
          onClick={stop}
          disabled={isPending}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium disabled:opacity-50"
        >
          {isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <ArrowLeft size={14} />
          )}
          Return to {returnToName}
        </button>
        {error && (
          <span className="text-xs text-red-900 font-medium">{error}</span>
        )}
      </div>
    </div>
  )
}
