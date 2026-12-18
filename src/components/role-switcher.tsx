'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Loader2, UserCog } from 'lucide-react'

type ListUser = {
  id: string
  email: string | null
  firstName: string | null
  lastName: string | null
  fullName: string | null
  roles: string[]
}

export function RoleSwitcher({
  currentlyImpersonating,
}: {
  currentlyImpersonating: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [users, setUsers] = useState<ListUser[]>([])
  const [realUserId, setRealUserId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open || loaded) return
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch('/api/dev-tools/users')
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const j = (await r.json()) as {
          users: ListUser[]
          realUserId: string
        }
        if (cancelled) return
        setUsers(j.users)
        setRealUserId(j.realUserId)
        setLoaded(true)
      } catch (e) {
        if (cancelled) return
        setLoadError(e instanceof Error ? e.message : 'Failed to load users.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, loaded])

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t)) return
      if (buttonRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return users
    return users.filter((u) => {
      const name = (u.fullName ?? '').toLowerCase()
      const email = (u.email ?? '').toLowerCase()
      const roles = u.roles.join(',').toLowerCase()
      return name.includes(q) || email.includes(q) || roles.includes(q)
    })
  }, [users, query])

  const start = (u: ListUser) => {
    if (u.id === realUserId) {
      stop()
      return
    }
    startTransition(async () => {
      try {
        const r = await fetch('/api/dev-tools/impersonate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: u.id }),
        })
        if (!r.ok) {
          const body = (await r.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error ?? `HTTP ${r.status}`)
        }
        setOpen(false)
        router.refresh()
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'Failed to start impersonation.')
      }
    })
  }

  const stop = () => {
    startTransition(async () => {
      try {
        await fetch('/api/dev-tools/impersonate', { method: 'DELETE' })
        setOpen(false)
        router.refresh()
      } catch {
        // silent — banner will still be the source of truth
      }
    })
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={isPending}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border disabled:opacity-50 ${
          currentlyImpersonating
            ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
            : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
        }`}
        title="Impersonate another user (admin-only)"
      >
        {isPending ? (
          <Loader2 size={12} className="animate-spin" />
        ) : (
          <UserCog size={12} />
        )}
        {currentlyImpersonating ? 'Impersonating…' : 'View as'}
        <ChevronDown size={12} />
      </button>
      {open && (
        <div
          ref={panelRef}
          className="absolute right-0 mt-1 w-80 bg-white border border-gray-200 rounded-md shadow-lg z-40"
        >
          <div className="p-2 border-b border-gray-100">
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, email, or role…"
              className="w-full px-2 py-1 text-sm border border-gray-200 rounded focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B]"
            />
          </div>
          {loadError && (
            <div className="px-3 py-2 text-xs text-red-800 bg-red-50 border-b border-red-100">
              {loadError}
            </div>
          )}
          {!loaded && !loadError && (
            <div className="px-3 py-4 text-xs text-gray-500 flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" />
              Loading users…
            </div>
          )}
          {loaded && filtered.length === 0 && (
            <div className="px-3 py-4 text-xs text-gray-500">
              No users match.
            </div>
          )}
          <div className="max-h-80 overflow-y-auto">
            {filtered.map((u) => {
              const isSelf = u.id === realUserId
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => start(u)}
                  className="w-full text-left px-3 py-2 hover:bg-gray-50 border-b border-gray-100 last:border-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-gray-900 truncate">
                        {u.fullName ?? '(no name)'}{' '}
                        {isSelf && (
                          <span className="text-xs text-blue-700 font-semibold">
                            (You)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500 truncate">
                        {u.email ?? '—'}
                      </div>
                    </div>
                    {u.roles.length > 0 && (
                      <div className="flex-shrink-0 text-right">
                        {u.roles.map((r) => (
                          <span
                            key={r}
                            className="inline-block ml-1 px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-medium"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
          {currentlyImpersonating && (
            <div className="p-2 border-t border-gray-100">
              <button
                type="button"
                onClick={stop}
                className="w-full px-2 py-1 text-xs text-amber-900 bg-amber-100 hover:bg-amber-200 rounded font-medium"
              >
                Stop impersonating
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
