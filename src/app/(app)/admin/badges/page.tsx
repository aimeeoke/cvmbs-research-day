import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { EARLY_BIRD_COUNT } from '@/lib/leaderboard/achievements'
import { computeEffectiveAchievementsForAbstract } from '@/lib/leaderboard/abstract-effective-achievements'
import {
  ACHIEVEMENT_LIST,
  ACHIEVEMENTS,
  FAMILY_LABELS,
  RARITY_ORDER,
  type Achievement,
  type AchievementFamily,
  type AchievementKey,
} from '@/lib/leaderboard/achievements-catalog'
import { richTextToPlainText } from '@/lib/rich-text'

export const metadata = { title: 'Badges · Admin' }

export const dynamic = 'force-dynamic'

// Family order used across the catalog UI — keep in sync with the review page.
const FAMILY_ORDER: AchievementFamily[] = [
  'timing',
  'content',
  'boss',
  'authors',
  'affiliations',
  'funding',
  'attendance',
  'green_labs',
  'day_of',
]

export default async function AdminBadgesIndex() {
  const supabase = await createClient()

  const { data: event } = await supabase
    .from('events')
    .select('id, submission_closes_at')
    .eq('is_active', true)
    .maybeSingle()

  if (!event) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <p className="text-gray-600">No active event.</p>
      </div>
    )
  }

  const [{ data: subs }, { data: authors }, { data: overrides }, { data: earlyBirdRows }] =
    await Promise.all([
      supabase
        .from('submissions')
        .select(
          `id, status, submitted_at, title, abstract, funding, affiliations,
           presenter_previous_rd_count`
        )
        .eq('event_id', event.id)
        .neq('status', 'withdrawn')
        .order('submitted_at', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
      supabase
        .from('submission_authors')
        .select('submission_id, display_name, is_presenter, is_mentor'),
      supabase
        .from('badge_overrides')
        .select('submission_id, badge_key, action'),
      supabase
        .from('submissions')
        .select('id')
        .eq('event_id', event.id)
        .not('submitted_at', 'is', null)
        .neq('status', 'withdrawn')
        .order('submitted_at', { ascending: true })
        .limit(EARLY_BIRD_COUNT),
    ])

  type Sub = {
    id: string
    status: string
    submitted_at: string | null
    title: string | null
    abstract: string | null
    funding: string | null
    affiliations: string[] | null
    presenter_previous_rd_count: number | null
  }
  const submissions = (subs ?? []) as Sub[]
  const authorsBySub = new Map<
    string,
    Array<{ display_name: string | null; is_presenter: boolean; is_mentor: boolean }>
  >()
  for (const row of (authors ?? []) as Array<{
    submission_id: string
    display_name: string | null
    is_presenter: boolean
    is_mentor: boolean
  }>) {
    const list = authorsBySub.get(row.submission_id) ?? []
    list.push(row)
    authorsBySub.set(row.submission_id, list)
  }
  const overridesBySub = new Map<
    string,
    Array<{ badge_key: string; action: 'grant' | 'revoke' }>
  >()
  for (const row of (overrides ?? []) as Array<{
    submission_id: string
    badge_key: string
    action: 'grant' | 'revoke'
  }>) {
    const list = overridesBySub.get(row.submission_id) ?? []
    list.push({ badge_key: row.badge_key, action: row.action })
    overridesBySub.set(row.submission_id, list)
  }

  // First Blood: single min(submitted_at) non-withdrawn.
  let firstBloodId: string | null = null
  let firstBloodTs: string | null = null
  for (const s of submissions) {
    if (!s.submitted_at) continue
    if (firstBloodTs === null || s.submitted_at < firstBloodTs) {
      firstBloodTs = s.submitted_at
      firstBloodId = s.id
    }
  }

  const earliestIds = new Set((earlyBirdRows ?? []).map((r) => r.id as string))

  type Row = {
    id: string
    presenter: string
    titlePlain: string
    status: string
    effective: AchievementKey[]
    overrideCount: number
  }

  // Tally across all abstracts — drives the top sticker-order summary.
  const tally = new Map<AchievementKey, number>()
  const bump = (k: AchievementKey) => tally.set(k, (tally.get(k) ?? 0) + 1)

  const rows: Row[] = submissions.map((s) => {
    const auth = authorsBySub.get(s.id) ?? []
    const presenterName =
      auth.find((a) => a.is_presenter)?.display_name ?? '(no presenter)'
    const authorCount = auth.length
    const mentorCount = auth.filter((a) => a.is_mentor).length
    const subOverrides = overridesBySub.get(s.id) ?? []
    const { effective } = computeEffectiveAchievementsForAbstract({
      id: s.id,
      submittedAt: s.submitted_at,
      submissionClosesAt: event.submission_closes_at ?? null,
      isAmongFirstN: earliestIds.has(s.id),
      isFirstBlood: s.id === firstBloodId,
      authorCount,
      mentorCount,
      titleHtml: s.title,
      abstractHtml: s.abstract,
      affiliations: s.affiliations ?? [],
      funding: s.funding,
      presenterPreviousRdCount: s.presenter_previous_rd_count,
      overrides: subOverrides,
    })

    for (const key of effective) bump(key)

    return {
      id: s.id,
      presenter: presenterName,
      titlePlain: richTextToPlainText(s.title) || '(untitled)',
      status: s.status,
      effective: Array.from(effective),
      overrideCount: subOverrides.length,
    }
  })

  const totalEffective = Array.from(tally.values()).reduce((a, b) => a + b, 0)
  const totalOverrides = Array.from(overridesBySub.values()).reduce(
    (sum, list) => sum + list.length,
    0
  )

  // Sort catalog once for the tally rendering — family then rarity then label.
  const sortedCatalog: Achievement[] = [...ACHIEVEMENT_LIST].sort((a, b) => {
    const fa = FAMILY_ORDER.indexOf(a.family)
    const fb = FAMILY_ORDER.indexOf(b.family)
    if (fa !== fb) return fa - fb
    const r = RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity]
    if (r !== 0) return r
    return a.label.localeCompare(b.label)
  })

  // Render rows sorted by effective count descending so the most-badged
  // abstracts float up — useful when you're spot-checking the sticker list.
  const rowsSorted = [...rows].sort((a, b) => {
    if (b.effective.length !== a.effective.length) {
      return b.effective.length - a.effective.length
    }
    return a.presenter.localeCompare(b.presenter)
  })

  return (
    <div className="mx-auto max-w-6xl p-6 space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-indigo-700 hover:underline">
          ← Back to admin
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Badge review</h1>
        <p className="mt-1 text-sm text-gray-600">
          {totalEffective} total stickers to print across {rows.length}{' '}
          abstract{rows.length === 1 ? '' : 's'}.
          {totalOverrides > 0 && (
            <>
              {' '}
              <span className="font-medium">{totalOverrides}</span> admin
              override{totalOverrides === 1 ? '' : 's'} active.
            </>
          )}
        </p>
      </div>

      <StickerTally catalog={sortedCatalog} tally={tally} />

      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Abstracts ({rowsSorted.length})
          </h2>
          <p className="text-xs text-gray-500">
            Click a presenter&apos;s name (or the Assign / revoke button) to
            grant or revoke stickers for that abstract.
          </p>
        </div>
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr className="text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                <th className="px-3 py-2">Presenter</th>
                <th className="px-3 py-2 text-right">Badges</th>
                <th className="px-3 py-2">Earned</th>
                <th className="px-3 py-2 text-right">Overrides</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rowsSorted.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-3 py-2 align-top">
                    <Link
                      href={`/admin/badges/${r.id}`}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      {r.presenter}
                    </Link>
                    <div
                      className="truncate text-xs text-gray-500"
                      title={r.titlePlain}
                    >
                      {r.titlePlain}
                    </div>
                    <span className="mt-0.5 inline-block rounded bg-gray-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-gray-700">
                      {r.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 align-top text-right tabular-nums font-semibold text-gray-900">
                    {r.effective.length}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <BadgeEmojiRow keys={r.effective} />
                  </td>
                  <td className="px-3 py-2 align-top text-right tabular-nums">
                    {r.overrideCount > 0 ? (
                      <span className="font-semibold text-amber-700">
                        {r.overrideCount}
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top text-right">
                    <Link
                      href={`/admin/badges/${r.id}`}
                      className="inline-flex items-center whitespace-nowrap rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      Assign / revoke →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

/**
 * Top sticker-order tally. Every badge in the catalog gets a cell so Aimee
 * can scan which stickers to order and which to skip. Zero-count entries
 * dim out; non-zero entries print a prominent count next to the label.
 */
function StickerTally({
  catalog,
  tally,
}: {
  catalog: Achievement[]
  tally: Map<AchievementKey, number>
}) {
  const grouped = new Map<AchievementFamily, Achievement[]>()
  for (const a of catalog) {
    const list = grouped.get(a.family) ?? []
    list.push(a)
    grouped.set(a.family, list)
  }
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">
          🏷️ Stickers to order
        </h2>
        <p className="text-xs text-gray-500">
          Count = how many physical stickers you&apos;ll need per design,
          based on current effective badges (computed + overrides).
        </p>
      </div>
      <div className="mt-3 space-y-4">
        {FAMILY_ORDER.map((fam) => {
          const list = grouped.get(fam) ?? []
          if (list.length === 0) return null
          return (
            <div key={fam}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                {FAMILY_LABELS[fam]}
              </h3>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
                {list.map((a) => {
                  const n = tally.get(a.key) ?? 0
                  const zero = n === 0
                  return (
                    <div
                      key={a.key}
                      className={`flex items-baseline justify-between gap-2 border-b border-gray-100 py-1 ${
                        zero ? 'opacity-40' : ''
                      }`}
                      title={a.blurb}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="text-base leading-none">
                          {a.emoji}
                        </span>
                        <span className="truncate text-sm text-gray-900">
                          {a.label}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 tabular-nums text-sm font-semibold ${
                          zero ? 'text-gray-400' : 'text-[#1E4D2B]'
                        }`}
                      >
                        {n}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/**
 * Compact emoji row — the at-a-glance summary per abstract in the index
 * table. Shows up to the first ~12 badges; "+N" overflow if there are
 * more. Hover title gives the full label list.
 */
function BadgeEmojiRow({ keys }: { keys: AchievementKey[] }) {
  if (keys.length === 0) {
    return <span className="text-xs italic text-gray-400">no badges</span>
  }
  const MAX = 12
  const shown = keys.slice(0, MAX)
  const rest = keys.length - shown.length
  const labelList = keys.map((k) => ACHIEVEMENTS[k]?.label ?? k).join(', ')
  return (
    <div
      className="flex flex-wrap items-center gap-1 text-lg leading-none"
      title={labelList}
    >
      {shown.map((k) => {
        const a = ACHIEVEMENTS[k]
        return (
          <span key={k} aria-label={a?.label ?? k}>
            {a?.emoji ?? '•'}
          </span>
        )
      })}
      {rest > 0 && (
        <span className="text-xs font-medium text-gray-500">+{rest}</span>
      )}
    </div>
  )
}
