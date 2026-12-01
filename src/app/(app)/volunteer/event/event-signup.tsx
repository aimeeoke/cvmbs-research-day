'use client'

import { useState, useTransition } from 'react'
import { cancelSignUp, signUpForRole } from './actions'

export type Slot =
  | { kind: 'primary' | 'backup'; state: 'empty' }
  | {
      kind: 'primary' | 'backup'
      state: 'filled'
      name: string
      isMe: boolean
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
  slots: Slot[]
  myIndex: number // -1 if not signed up
}

export function EventSignUp({
  roles,
  isAuthed,
  prefillName,
}: {
  roles: EventRole[]
  isAuthed: boolean
  prefillName: string
}) {
  return (
    <div className="space-y-3">
      {roles.map((r) => (
        <RoleCard
          key={r.id}
          role={r}
          isAuthed={isAuthed}
          prefillName={prefillName}
        />
      ))}
    </div>
  )
}

function RoleCard({
  role,
  isAuthed,
  prefillName,
}: {
  role: EventRole
  isAuthed: boolean
  prefillName: string
}) {
  const [name, setName] = useState(prefillName)
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const primaryFilled = role.slots
    .filter((s) => s.kind === 'primary')
    .filter((s) => s.state === 'filled').length
  const backupFilled = role.slots
    .filter((s) => s.kind === 'backup')
    .filter((s) => s.state === 'filled').length
  const totalFilled = primaryFilled + backupFilled
  const totalSlots = role.slots.length
  const isFull = totalFilled >= totalSlots
  const alreadySignedUp = role.myIndex >= 0

  const handleSignUp = () => {
    setError(null)
    startTransition(async () => {
      const result = await signUpForRole(role.id, name, phone)
      if (!result.ok) setError(result.error)
      else setPhone('')
    })
  }

  const handleCancel = () => {
    if (!window.confirm('Cancel your volunteer sign-up for this role?')) return
    setError(null)
    startTransition(async () => {
      const result = await cancelSignUp(role.id)
      if (!result.ok) setError(result.error)
    })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wide text-[#1E4D2B] font-semibold">
            {role.time_label}
          </div>
          <div className="text-sm text-gray-800 mt-0.5">{role.description}</div>
        </div>
        <div className="text-right text-xs">
          <div
            className={`font-semibold ${
              isFull ? 'text-green-700' : 'text-gray-900'
            }`}
          >
            {totalFilled} / {totalSlots} filled
          </div>
          <div className="text-gray-500">
            {role.min_count} primary + {role.min_count} backup
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm">
        {role.slots.map((slot, i) => {
          const filled = slot.state === 'filled'
          const isMe = filled && slot.isMe
          return (
            <div
              key={i}
              className={`flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 ${
                isMe
                  ? 'border-[#1E4D2B] bg-[#f0f8f2]'
                  : filled
                  ? 'border-gray-200 bg-gray-50'
                  : 'border-dashed border-gray-300 bg-white'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-block text-[10px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 ${
                    slot.kind === 'primary'
                      ? 'bg-[#1E4D2B] text-white'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {slot.kind}
                </span>
                <span
                  className={`truncate ${
                    filled ? 'text-gray-900' : 'text-gray-400 italic'
                  }`}
                >
                  {filled ? slot.name : 'open'}
                </span>
              </div>
              {isMe && (
                <span className="text-[10px] text-[#1E4D2B] font-semibold uppercase">
                  You
                </span>
              )}
            </div>
          )
        })}
      </div>

      {alreadySignedUp ? (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-[#1E4D2B] font-medium">
            You&apos;re signed up for this role.
          </span>
          <button
            type="button"
            onClick={handleCancel}
            disabled={pending}
            className="text-xs text-red-700 hover:text-red-900 underline disabled:opacity-50"
          >
            Cancel my sign-up
          </button>
        </div>
      ) : isFull ? (
        <div className="text-xs text-gray-500 italic pt-1">
          Full (including backups). Thank you!
        </div>
      ) : isAuthed ? (
        <div className="space-y-1.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Name (as you'd like it shown)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={pending}
              className="rounded-md border border-gray-300 px-2 py-1 text-sm"
            />
            <input
              type="tel"
              placeholder="Phone (private — committee only)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={pending}
              className="rounded-md border border-gray-300 px-2 py-1 text-sm"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSignUp}
              disabled={pending || !name.trim() || !phone.trim()}
              className="rounded-md bg-[#1E4D2B] text-white text-sm px-3 py-1 hover:bg-[#1E4D2B]/90 disabled:opacity-50"
            >
              {pending ? 'Signing up…' : 'Sign up'}
            </button>
          </div>
        </div>
      ) : null}

      {error && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1">
          {error}
        </div>
      )}
    </div>
  )
}
