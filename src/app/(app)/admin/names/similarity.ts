// Helpers for grouping and fuzzy-matching free-text author names.
//
// Grouping strategy: normalize a name down to a last-name key by stripping
// punctuation, lowercasing, dropping common post-nominal suffixes, and taking
// the last whitespace-separated token. "Alex Chen", "A. Chen", "Chen, Alex"
// and "Alex Chen, PhD" all collapse to "chen".
//
// Similarity strategy: Jaro-Winkler on the normalized (lowercase,
// punctuation-stripped) full name. Picked over Levenshtein because it
// rewards shared prefixes, which matches how human typos cluster — "Alex"
// and "Alek" score higher than "Alex" and "Xela".

const SUFFIX_TOKENS = new Set([
  'jr',
  'sr',
  'ii',
  'iii',
  'iv',
  'md',
  'phd',
  'dvm',
  'dds',
  'esq',
  'ms',
  'mph',
  'mba',
  'ma',
  'ba',
  'bs',
])

export function normalizeLastNameKey(fullName: string): string {
  const raw = fullName.trim()
  if (!raw) return ''
  // "Last, First" → use the part before the comma as the surname candidate.
  const commaIdx = raw.indexOf(',')
  const surnamePart = commaIdx >= 0 ? raw.slice(0, commaIdx) : raw
  const cleaned = surnamePart
    .toLowerCase()
    .replace(/[.,;:"()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const tokens = cleaned.split(' ').filter(Boolean)
  while (tokens.length > 1 && SUFFIX_TOKENS.has(tokens[tokens.length - 1]!)) {
    tokens.pop()
  }
  return tokens[tokens.length - 1] ?? ''
}

export function normalizeForSimilarity(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,;:"()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function jaro(a: string, b: string): number {
  if (!a.length || !b.length) return 0
  if (a === b) return 1
  const matchWindow = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1)
  const aMatched = new Array<boolean>(a.length).fill(false)
  const bMatched = new Array<boolean>(b.length).fill(false)
  let matches = 0
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchWindow)
    const end = Math.min(i + matchWindow + 1, b.length)
    for (let j = start; j < end; j++) {
      if (bMatched[j]) continue
      if (a[i] !== b[j]) continue
      aMatched[i] = true
      bMatched[j] = true
      matches++
      break
    }
  }
  if (matches === 0) return 0
  let transpositions = 0
  let k = 0
  for (let i = 0; i < a.length; i++) {
    if (!aMatched[i]) continue
    while (!bMatched[k]) k++
    if (a[i] !== b[k]) transpositions++
    k++
  }
  transpositions /= 2
  return (matches / a.length + matches / b.length + (matches - transpositions) / matches) / 3
}

export function jaroWinkler(a: string, b: string): number {
  const j = jaro(a, b)
  if (j === 0) return 0
  let prefix = 0
  const cap = Math.min(4, a.length, b.length)
  for (let i = 0; i < cap; i++) {
    if (a[i] === b[i]) prefix++
    else break
  }
  return j + prefix * 0.1 * (1 - j)
}

export function nameSimilarity(a: string, b: string): number {
  return jaroWinkler(normalizeForSimilarity(a), normalizeForSimilarity(b))
}
