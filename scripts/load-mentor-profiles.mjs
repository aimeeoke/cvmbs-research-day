#!/usr/bin/env node
// Reads docs/ResearchDay_mentors.xlsx and emits a migration that:
//   1. Backfills first_name / last_name / full_name on the matching profile
//      rows (mentors who signed up via magic link without ever filling in
//      the signup form have email but null names).
//   2. Grants the 'mentor' role in user_roles so impersonation + any future
//      role-based gating can find them.
//
// Rows without a UID (mentors who haven't signed up) are reported in the
// summary but skipped — nothing to update until they have an auth account.
//
// Usage:  node scripts/load-mentor-profiles.mjs
// Output: supabase/migrations/2026-12-18_load_mentor_names_and_roles.sql
//
// Idempotent: all UPDATEs are keyed by id, and the user_roles INSERT uses
// ON CONFLICT DO NOTHING against the composite PK.

import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '..')

const XLSX_PATH = join(repoRoot, 'docs/ResearchDay_mentors.xlsx')
const OUT_PATH = join(
  repoRoot,
  'supabase/migrations/2026-12-18_load_mentor_names_and_roles.sql'
)

function unzipPart(part) {
  return execFileSync('unzip', ['-p', XLSX_PATH, part], {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  })
}

function xmlDecode(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function colToIndex(letters) {
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

function readXlsx() {
  const stringsXml = unzipPart('xl/sharedStrings.xml')
  const sharedStrings = []
  const siRe = /<si>([\s\S]*?)<\/si>/g
  let m
  while ((m = siRe.exec(stringsXml))) {
    const inner = m[1]
    const tRe = /<t[^>]*>([\s\S]*?)<\/t>/g
    const parts = []
    let tm
    while ((tm = tRe.exec(inner))) parts.push(xmlDecode(tm[1]))
    sharedStrings.push(parts.join(''))
  }

  const sheetXml = unzipPart('xl/worksheets/sheet1.xml')
  const rows = []
  const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g
  let rm
  while ((rm = rowRe.exec(sheetXml))) {
    const inner = rm[1]
    const cells = {}
    const cellRe = /<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^/>]*)\/>/g
    let cm
    while ((cm = cellRe.exec(inner))) {
      const attrs = cm[1] ?? cm[3] ?? ''
      const content = cm[2] ?? ''
      const refMatch = /\br="([A-Z]+)(\d+)"/.exec(attrs)
      if (!refMatch) continue
      const colIdx = colToIndex(refMatch[1])
      const typeMatch = /\bt="([^"]+)"/.exec(attrs)
      const t = typeMatch?.[1]
      const vMatch = /<v>([\s\S]*?)<\/v>/.exec(content)
      const raw = vMatch?.[1]
      if (raw === undefined) continue
      let value
      if (t === 's') value = sharedStrings[parseInt(raw, 10)] ?? ''
      else if (t === 'str' || t === 'inlineStr') value = xmlDecode(raw)
      else value = raw
      cells[colIdx] = value
    }
    const maxCol = Object.keys(cells).reduce(
      (max, k) => Math.max(max, Number(k)),
      -1
    )
    const row = []
    for (let i = 0; i <= maxCol; i++) row.push(cells[i] ?? '')
    rows.push(row)
  }
  return rows
}

function parseMentorName(raw) {
  // Expected format: "Last, First". Split on the first comma — anything
  // before is last, anything after is first. Collapses to the "Last, First"
  // that was already in the xlsx; the opposite "First Last" layout isn't used.
  const idx = raw.indexOf(',')
  if (idx === -1) return { lastName: raw.trim(), firstName: '' }
  return {
    lastName: raw.slice(0, idx).trim(),
    firstName: raw.slice(idx + 1).trim(),
  }
}

function sqlString(s) {
  return "'" + String(s).replace(/'/g, "''") + "'"
}

function main() {
  const rows = readXlsx()
  const [header, ...data] = rows

  const idx = Object.fromEntries(header.map((h, i) => [String(h).trim(), i]))
  for (const col of ['mentor', 'email', 'uid']) {
    if (!(col in idx)) throw new Error(`xlsx missing required column: ${col}`)
  }

  const ready = []
  const skippedNoUid = []
  const skippedOther = []

  for (const row of data) {
    const rawName = (row[idx.mentor] ?? '').trim()
    const email = (row[idx.email] ?? '').trim().toLowerCase()
    const uid = (row[idx.uid] ?? '').trim()

    if (!rawName && !email && !uid) continue // blank line

    if (!uid) {
      skippedNoUid.push({ rawName, email })
      continue
    }

    // Shape-check the uid. Supabase user ids are UUIDs — reject anything else
    // to catch stray data before it hits the DB.
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        uid
      )
    ) {
      skippedOther.push({ rawName, email, uid, reason: 'uid not a UUID' })
      continue
    }

    const { lastName, firstName } = parseMentorName(rawName)
    if (!lastName || !firstName) {
      skippedOther.push({ rawName, email, uid, reason: 'could not parse name' })
      continue
    }

    const fullName = `${firstName} ${lastName}`
    ready.push({ uid, email, firstName, lastName, fullName })
  }

  // Compose SQL.
  const valueRows = ready
    .map(
      ({ uid, email, firstName, lastName, fullName }) =>
        `  (${sqlString(uid)}::uuid, ${sqlString(email)}, ` +
        `${sqlString(firstName)}, ${sqlString(lastName)}, ${sqlString(fullName)})`
    )
    .join(',\n')

  const sql = `-- Mentor profile backfill + role assignment — generated by
-- scripts/load-mentor-profiles.mjs from docs/ResearchDay_mentors.xlsx.
--
-- Loaded: ${ready.length} mentors with UIDs (signed-up accounts).
-- Skipped (no UID yet — haven't signed up): ${skippedNoUid.length}.
${skippedOther.length ? `-- Skipped (other): ${skippedOther.length}.\n` : ''}--
-- Idempotent:
--   * profiles UPDATE is keyed by id and overwrites whatever name/email
--     is currently there with the curated values from the xlsx.
--   * user_roles INSERT uses ON CONFLICT DO NOTHING against (user_id, role).

BEGIN;

WITH incoming (uid, email, first_name, last_name, full_name) AS (
  VALUES
${valueRows}
)
UPDATE profiles p
SET
  first_name = i.first_name,
  last_name  = i.last_name,
  full_name  = i.full_name,
  email      = i.email
FROM incoming i
WHERE p.id = i.uid;

INSERT INTO user_roles (user_id, role)
SELECT uid, 'mentor'
FROM (VALUES
${ready.map((r) => `  (${sqlString(r.uid)}::uuid)`).join(',\n')}
) AS incoming(uid)
ON CONFLICT (user_id, role) DO NOTHING;

COMMIT;
`

  writeFileSync(OUT_PATH, sql)

  console.log(`Wrote ${OUT_PATH}`)
  console.log(`  loaded:        ${ready.length}`)
  console.log(`  skipped (no UID): ${skippedNoUid.length}`)
  if (skippedNoUid.length) {
    for (const s of skippedNoUid) {
      console.log(`    - ${s.rawName} <${s.email}>`)
    }
  }
  if (skippedOther.length) {
    console.log(`  skipped (other): ${skippedOther.length}`)
    for (const s of skippedOther) {
      console.log(
        `    - [${s.reason}] ${s.rawName} <${s.email}> uid=${s.uid}`
      )
    }
  }
}

main()
