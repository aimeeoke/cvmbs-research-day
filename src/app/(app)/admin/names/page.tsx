import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import {
  NamesClient,
  type NameCluster,
  type UnlinkedNameRow,
} from './names-client'
import { nameSimilarity, normalizeLastNameKey } from './similarity'

const SIMILARITY_THRESHOLD = 0.88
const MAX_HINTS_PER_ROW = 3

export const metadata = { title: 'Names · Admin' }

/**
 * Admin name-canonicalization tool.
 *
 * Lists every distinct free-text author name across all submissions where
 * the author is NOT linked to a profile or faculty row (i.e. someone the
 * submitter typed in by hand). Same person, different spellings will each
 * show up as their own row so the admin can rename one into the other and
 * merge them.
 *
 * This is the "fix student misspellings" workflow — Green Labs point
 * attribution and the Green Pipette race depend on being able to count
 * distinct people, so "Alex Chen" and "Alex C" need to become one row.
 *
 * Uses server-side grouping in TS (not a Postgres GROUP BY) because the
 * scale is small — hundreds of authors, not millions.
 */
export default async function AdminNamesPage() {
  const supabase = await createClient()

  const { data: rows, error } = await supabase
    .from('submission_authors')
    .select('display_name, submission_id, is_presenter, is_mentor, department_id, affiliation')
    .is('profile_id', null)
    .is('faculty_id', null)
    .not('display_name', 'is', null)

  if (error) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <p className="text-red-900 font-medium">
            Could not load author names.
          </p>
          <p className="text-sm text-red-800 mt-1">{error.message}</p>
        </div>
      </div>
    )
  }

  const { data: departments } = await supabase
    .from('departments')
    .select('id, name, short_name')
    .order('sort_order')

  const deptById = new Map(
    (departments ?? []).map((d) => [
      d.id as string,
      { name: d.name as string, short: (d.short_name as string | null) ?? null },
    ])
  )

  // Group by exact display_name (case-sensitive so misspellings stay separate).
  const byName = new Map<
    string,
    {
      count: number
      submissions: Set<string>
      roles: { presenter: number; mentor: number; coauthor: number }
      depts: Set<string>
      affiliations: Set<string>
    }
  >()
  for (const row of rows ?? []) {
    const raw = (row.display_name as string | null) ?? ''
    const name = raw.trim()
    if (!name) continue
    const entry = byName.get(name) ?? {
      count: 0,
      submissions: new Set<string>(),
      roles: { presenter: 0, mentor: 0, coauthor: 0 },
      depts: new Set<string>(),
      affiliations: new Set<string>(),
    }
    entry.count++
    entry.submissions.add(row.submission_id as string)
    if (row.is_presenter) entry.roles.presenter++
    else if (row.is_mentor) entry.roles.mentor++
    else entry.roles.coauthor++
    if (row.department_id) {
      const d = deptById.get(row.department_id as string)
      if (d) entry.depts.add(d.short ?? d.name)
    }
    const aff = (row.affiliation as string | null)?.trim()
    if (aff) entry.affiliations.add(aff)
    byName.set(name, entry)
  }

  const nameRows: UnlinkedNameRow[] = Array.from(byName.entries())
    .map(([name, entry]) => ({
      name,
      count: entry.count,
      submissionCount: entry.submissions.size,
      roles: entry.roles,
      depts: Array.from(entry.depts).sort(),
      affiliations: Array.from(entry.affiliations).sort(),
      // similarTo is backfilled below after we've computed cross-row scores.
      similarTo: [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  // Attach up to MAX_HINTS_PER_ROW similar-looking names (across the full
  // list, not just within a cluster — the whole point of fuzzy hints is
  // catching pairs whose last-name keys differ, like "Smith" vs. "Smyth").
  // n² but n ≈ 500 so this is fast.
  for (const row of nameRows) {
    const scored = nameRows
      .filter((other) => other.name !== row.name)
      .map((other) => ({
        name: other.name,
        similarity: nameSimilarity(row.name, other.name),
      }))
      .filter((s) => s.similarity >= SIMILARITY_THRESHOLD)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, MAX_HINTS_PER_ROW)
    row.similarTo = scored
  }

  // Cluster rows by normalized last-name key.
  const clustersByKey = new Map<string, UnlinkedNameRow[]>()
  for (const row of nameRows) {
    const key = normalizeLastNameKey(row.name) || '(unparsed)'
    const bucket = clustersByKey.get(key) ?? []
    bucket.push(row)
    clustersByKey.set(key, bucket)
  }

  const clusters: NameCluster[] = Array.from(clustersByKey.entries())
    .map(([key, groupRows]) => ({
      key,
      label:
        key === '(unparsed)'
          ? '(unparsed)'
          : key.charAt(0).toUpperCase() + key.slice(1),
      rows: groupRows.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    // Multi-name clusters first (visible duplicates), then singletons with
    // cross-cluster similarity hints (hidden duplicates), then clean singletons.
    .sort((a, b) => {
      const aScore = clusterPriority(a)
      const bScore = clusterPriority(b)
      if (aScore !== bScore) return aScore - bScore
      return a.label.localeCompare(b.label)
    })

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
      <div>
        <Link
          href="/admin"
          className="text-xs text-gray-500 hover:text-gray-700 underline"
        >
          ← Back to admin
        </Link>
        <h1 className="text-3xl font-bold text-[#1E4D2B] mt-2">
          Author names
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Free-text author names not linked to a profile or faculty record.
          Grouped by last name; multi-name groups surface duplicates first,
          and similar-looking names are flagged across groups so typos like
          &quot;Smith&quot; / &quot;Smyth&quot; still get caught. Renaming
          updates every row with the exact same current spelling. Only
          unlinked rows are touched.
        </p>
      </div>

      <NamesClient clusters={clusters} />
    </div>
  )
}

// Priority buckets for ordering clusters:
// 0 = multi-name (duplicates you can see at a glance)
// 1 = singleton with fuzzy hints (duplicates hiding across groups)
// 2 = clean singleton (probably fine; hidden behind a toggle in the UI)
function clusterPriority(c: NameCluster): number {
  if (c.rows.length > 1) return 0
  if (c.rows.some((r) => r.similarTo.length > 0)) return 1
  return 2
}
