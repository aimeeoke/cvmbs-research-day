// Shared compute for "which badges does this abstract effectively have?"
//
// Three surfaces consume this:
//   - /submit?id=...                 (presenter sees own earned badges)
//   - /admin/badges                  (index + sticker tally)
//   - /admin/badges/[id]             (per-abstract review summary)
//
// Keeps per-abstract compute + attendance + overrides in one place so the
// three surfaces stay in agreement. Green Ambassador is intentionally NOT
// folded in here — it's a per-author cert cross-reference, not a per-abstract
// attribute, so it lives in presenter-achievements.ts for the user-facing
// /achievements page and (eventually) a separate cert-match pass for the
// admin surfaces.

import {
  computeAchievementsForAbstract,
  computeAttendanceAchievements,
  type AbstractAchievementInput,
} from './achievements'
import type { AchievementKey } from './achievements-catalog'

export type AbstractOverrideRow = {
  badge_key: string
  action: 'grant' | 'revoke'
}

export type EffectiveAchievementsInput = AbstractAchievementInput & {
  /** Presenter's prior Research Day count — feeds attendance badges. */
  presenterPreviousRdCount: number | null
  overrides: readonly AbstractOverrideRow[]
}

export type EffectiveAchievements = {
  /** Keys fired by the pure compute step (pre-override). */
  computed: Set<AchievementKey>
  /** Keys that survived override application. Use for display + tallies. */
  effective: Set<AchievementKey>
  /** Overrides keyed by badge — handy for admin UI rendering. */
  overridesByKey: Map<AchievementKey, 'grant' | 'revoke'>
}

export function computeEffectiveAchievementsForAbstract(
  input: EffectiveAchievementsInput
): EffectiveAchievements {
  const perAbstract = computeAchievementsForAbstract(input)
  const attendance = computeAttendanceAchievements({
    presenterPreviousRdCount: input.presenterPreviousRdCount,
  })

  // Both sets feed the "computed" bucket — attendance is derived from the
  // presenter's answer on the submit form, so from a sticker-ordering point
  // of view it's just another computed badge for this abstract.
  const computed = new Set<AchievementKey>(perAbstract)
  for (const k of attendance) computed.add(k)

  const overridesByKey = new Map<AchievementKey, 'grant' | 'revoke'>()
  for (const o of input.overrides) {
    overridesByKey.set(o.badge_key as AchievementKey, o.action)
  }

  const effective = new Set<AchievementKey>(computed)
  for (const [key, action] of overridesByKey) {
    if (action === 'grant') effective.add(key)
    else effective.delete(key)
  }

  return { computed, effective, overridesByKey }
}
