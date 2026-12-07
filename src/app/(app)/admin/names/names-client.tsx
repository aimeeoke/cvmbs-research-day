'use client'

import { useMemo, useState, useTransition } from 'react'
import { Check, Pencil, Search, Sparkles, X } from 'lucide-react'
import { renameAuthorName } from './actions'

export type UnlinkedNameRow = {
  name: string
  count: number
  submissionCount: number
  roles: { presenter: number; mentor: number; coauthor: number }
  depts: string[]
  affiliations: string[]
  similarTo: Array<{ name: string; similarity: number }>
}

export type NameCluster = {
  key: string
  label: string
  rows: UnlinkedNameRow[]
}

export function NamesClient({ clusters }: { clusters: NameCluster[] }) {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [banner, setBanner] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const [busyName, setBusyName] = useState<string | null>(null)
  const [showCleanSingletons, setShowCleanSingletons] = useState(false)
  const [, startTransition] = useTransition()

  const { multiName, singletonsWithHints, cleanSingletons, totalNames } =
    useMemo(() => {
      const multi: NameCluster[] = []
      const hinted: NameCluster[] = []
      const clean: NameCluster[] = []
      let total = 0
      for (const c of clusters) {
        total += c.rows.length
        if (c.rows.length > 1) multi.push(c)
        else if (c.rows.some((r) => r.similarTo.length > 0)) hinted.push(c)
        else clean.push(c)
      }
      return {
        multiName: multi,
        singletonsWithHints: hinted,
        cleanSingletons: clean,
        totalNames: total,
      }
    }, [clusters])

  const filterClusters = (list: NameCluster[]) => {
    const q = query.trim().toLowerCase()
    if (!q) return list
    return list
      .map((c) => ({
        ...c,
        rows: c.rows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.similarTo.some((s) => s.name.toLowerCase().includes(q))
        ),
      }))
      .filter(
        (c) =>
          c.rows.length > 0 ||
          c.label.toLowerCase().includes(q) ||
          c.key.toLowerCase().includes(q)
      )
  }

  const filteredMulti = useMemo(
    () => filterClusters(multiName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [multiName, query]
  )
  const filteredHinted = useMemo(
    () => filterClusters(singletonsWithHints),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [singletonsWithHints, query]
  )
  const filteredClean = useMemo(
    () => filterClusters(cleanSingletons),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cleanSingletons, query]
  )

  const searching = query.trim().length > 0
  const matchedCount =
    filteredMulti.reduce((a, c) => a + c.rows.length, 0) +
    filteredHinted.reduce((a, c) => a + c.rows.length, 0) +
    filteredClean.reduce((a, c) => a + c.rows.length, 0)

  const startEdit = (name: string, prefill?: string) => {
    setEditing(name)
    setDraft(prefill ?? name)
    setBanner(null)
  }
  const cancelEdit = () => {
    setEditing(null)
    setDraft('')
  }

  const save = (oldName: string) => {
    const cleanNew = draft.trim()
    if (!cleanNew) {
      setBanner({ tone: 'error', text: 'New name cannot be blank.' })
      return
    }
    if (cleanNew === oldName) {
      cancelEdit()
      return
    }
    setBusyName(oldName)
    startTransition(async () => {
      try {
        const result = await renameAuthorName(oldName, cleanNew)
        setBusyName(null)
        setEditing(null)
        setDraft('')
        setBanner({
          tone: 'success',
          text:
            result.updated === 0
              ? `No rows to update. "${oldName}" may have already been renamed.`
              : `Renamed "${oldName}" → "${cleanNew}" on ${result.updated} row${
                  result.updated === 1 ? '' : 's'
                }.`,
        })
      } catch (err) {
        setBusyName(null)
        setBanner({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Failed to rename.',
        })
      }
    })
  }

  const renderClusterGroup = (list: NameCluster[]) =>
    list.map((cluster) => (
      <ClusterBlock
        key={cluster.key}
        cluster={cluster}
        editing={editing}
        draft={draft}
        busyName={busyName}
        onStartEdit={startEdit}
        onCancel={cancelEdit}
        onDraftChange={setDraft}
        onSave={save}
      />
    ))

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
      <div className="p-3 sm:p-4 border-b border-gray-200 space-y-2">
        <div className="relative max-w-sm">
          <Search
            size={14}
            className="absolute left-2 top-2.5 text-gray-400"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search names…"
            className="w-full pl-7 pr-2 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
          <span>
            {totalNames.toLocaleString()} distinct name
            {totalNames === 1 ? '' : 's'} in{' '}
            {clusters.length.toLocaleString()} last-name group
            {clusters.length === 1 ? '' : 's'}
          </span>
          <span className="text-gray-400">·</span>
          <span>{multiName.length.toLocaleString()} multi-name groups</span>
          <span className="text-gray-400">·</span>
          <span>
            {singletonsWithHints.length.toLocaleString()} singletons w/
            fuzzy matches
          </span>
          <span className="text-gray-400">·</span>
          <span>
            {cleanSingletons.length.toLocaleString()} clean singletons
          </span>
          {searching && (
            <>
              <span className="text-gray-400">·</span>
              <span className="font-medium text-gray-700">
                {matchedCount.toLocaleString()} match
                {matchedCount === 1 ? '' : 'es'}
              </span>
            </>
          )}
        </div>
        {banner && (
          <div
            className={`text-sm rounded-md px-3 py-2 ${
              banner.tone === 'success'
                ? 'bg-green-50 text-green-900 border border-green-200'
                : 'bg-red-50 text-red-900 border border-red-200'
            }`}
          >
            {banner.text}
          </div>
        )}
      </div>

      {totalNames === 0 ? (
        <div className="p-6 text-center text-sm text-gray-500">
          No unlinked author names yet. When people submit abstracts with
          hand-typed names, they show up here.
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {filteredMulti.length > 0 && (
            <SectionHeader
              title="Likely duplicates — same last name"
              subtitle="Two or more hand-typed spellings share a normalized last name. Pick the canonical spelling and rename the others to match."
              count={filteredMulti.length}
            />
          )}
          {renderClusterGroup(filteredMulti)}

          {filteredHinted.length > 0 && (
            <SectionHeader
              title="Possible typo pairs — fuzzy match across groups"
              subtitle="Only one spelling in this last-name group, but another name in the list looks similar enough to be a typo. Review each pair."
              count={filteredHinted.length}
            />
          )}
          {renderClusterGroup(filteredHinted)}

          {(showCleanSingletons || searching) && filteredClean.length > 0 && (
            <SectionHeader
              title="Unique names — no obvious match"
              subtitle={
                searching
                  ? 'Shown because they match your search.'
                  : 'Only one spelling in the list and no fuzzy hits. Probably fine, but skim if you have time.'
              }
              count={filteredClean.length}
            />
          )}
          {(showCleanSingletons || searching) &&
            renderClusterGroup(filteredClean)}

          {!showCleanSingletons && !searching && cleanSingletons.length > 0 && (
            <div className="p-3 sm:p-4 bg-gray-50">
              <button
                type="button"
                onClick={() => setShowCleanSingletons(true)}
                className="text-xs font-medium text-[#1E4D2B] hover:underline"
              >
                Show {cleanSingletons.length.toLocaleString()} clean
                singleton{cleanSingletons.length === 1 ? '' : 's'} (no
                likely duplicates)
              </button>
            </div>
          )}

          {searching &&
            filteredMulti.length === 0 &&
            filteredHinted.length === 0 &&
            filteredClean.length === 0 && (
              <div className="p-6 text-center text-sm text-gray-500">
                No names match your search.
              </div>
            )}
        </div>
      )}
    </div>
  )
}

function SectionHeader({
  title,
  subtitle,
  count,
}: {
  title: string
  subtitle: string
  count: number
}) {
  return (
    <div className="px-3 sm:px-4 py-2 bg-gray-50 border-y border-gray-200">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        <span className="text-xs text-gray-500">
          {count.toLocaleString()} group{count === 1 ? '' : 's'}
        </span>
      </div>
      <p className="text-xs text-gray-600 mt-0.5">{subtitle}</p>
    </div>
  )
}

function ClusterBlock({
  cluster,
  editing,
  draft,
  busyName,
  onStartEdit,
  onCancel,
  onDraftChange,
  onSave,
}: {
  cluster: NameCluster
  editing: string | null
  draft: string
  busyName: string | null
  onStartEdit: (name: string, prefill?: string) => void
  onCancel: () => void
  onDraftChange: (v: string) => void
  onSave: (name: string) => void
}) {
  if (cluster.rows.length === 0) return null
  return (
    <div className="p-3 sm:p-4 space-y-2">
      {cluster.rows.length > 1 && (
        <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {cluster.label}
          <span className="ml-1.5 text-gray-400 font-normal normal-case tracking-normal">
            ({cluster.rows.length} spellings)
          </span>
        </div>
      )}
      <div className="space-y-2">
        {cluster.rows.map((row) => (
          <NameRow
            key={row.name}
            row={row}
            editing={editing === row.name}
            draft={editing === row.name ? draft : ''}
            onStartEdit={(prefill) => onStartEdit(row.name, prefill)}
            onCancel={onCancel}
            onDraftChange={onDraftChange}
            onSave={() => onSave(row.name)}
            busy={busyName === row.name}
          />
        ))}
      </div>
    </div>
  )
}

function NameRow({
  row,
  editing,
  draft,
  onStartEdit,
  onCancel,
  onDraftChange,
  onSave,
  busy,
}: {
  row: UnlinkedNameRow
  editing: boolean
  draft: string
  onStartEdit: (prefill?: string) => void
  onCancel: () => void
  onDraftChange: (v: string) => void
  onSave: () => void
  busy: boolean
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
      <div className="flex-1 min-w-0">
        {editing ? (
          <input
            type="text"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            disabled={busy}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSave()
              if (e.key === 'Escape') onCancel()
            }}
            className="w-full px-2 py-1.5 border border-[#1E4D2B] rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
          />
        ) : (
          <div className="font-medium text-gray-900 truncate">{row.name}</div>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
          <span>
            {row.count} row{row.count === 1 ? '' : 's'} ·{' '}
            {row.submissionCount} submission
            {row.submissionCount === 1 ? '' : 's'}
          </span>
          {row.roles.presenter > 0 && (
            <span className="inline-flex px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 font-medium">
              {row.roles.presenter}× presenter
            </span>
          )}
          {row.roles.mentor > 0 && (
            <span className="inline-flex px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 font-medium">
              {row.roles.mentor}× mentor
            </span>
          )}
          {row.roles.coauthor > 0 && (
            <span className="inline-flex px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-medium">
              {row.roles.coauthor}× coauthor
            </span>
          )}
          {row.depts.map((d) => (
            <span
              key={`d-${d}`}
              className="inline-flex px-1.5 py-0.5 rounded bg-[#1E4D2B] text-white font-medium"
            >
              {d}
            </span>
          ))}
          {row.affiliations.map((a) => (
            <span
              key={`a-${a}`}
              className="inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-medium"
              title="Free-text affiliation"
            >
              {a}
            </span>
          ))}
        </div>
        {row.similarTo.length > 0 && !editing && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
              <Sparkles size={12} />
              Similar:
            </span>
            {row.similarTo.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => onStartEdit(s.name)}
                title={`Click to rename "${row.name}" → "${s.name}"`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 hover:border-amber-300"
              >
                <span>{s.name}</span>
                <span className="text-amber-600">
                  {Math.round(s.similarity * 100)}%
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 self-start sm:self-auto sm:pt-0.5">
        {editing ? (
          <>
            <button
              type="button"
              onClick={onSave}
              disabled={busy}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1E4D2B] text-white text-xs font-semibold hover:bg-[#163d22] disabled:opacity-50"
            >
              <Check size={14} />
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
            >
              <X size={14} />
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onStartEdit()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50"
          >
            <Pencil size={12} />
            Rename
          </button>
        )}
      </div>
    </div>
  )
}
