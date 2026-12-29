// Shared department-credit function for leaderboard scoring. Every
// competition that credits points to departments — Green Pipette, Golden
// Pipette (as weights on the per-presenter averages), and Department
// Turnout — reads from this.
//
// The rule (Dec 28, 2026 rewrite):
//   1. Find the abstract's Faculty Mentor 1 (mentor_slot='cvmbs_1').
//   2. If that mentor is CVMBS faculty with a known CVMBS department →
//      100% of the abstract's points go to that department.
//   3. Otherwise → needsReview=true, abstract contributes to no one.
//
// The previous version split across all CVMBS mentor departments with a
// configurable split_mode. That knob and its config column were removed
// (migration 2026-12-28_leaderboard_split_mode_drop.sql) along with the
// per-mentor list input — this function only cares about the primary.
//
// Return shape is kept identical (shares + needsReview) so existing
// point-distribution loops in callers don't need changes beyond the input
// they pass.

export type PrimaryMentor = {
  /** CVMBS faculty department id, or null if this mentor is external, non-
   *  CVMBS, or a faculty row with no department. */
  cvmbsDepartmentId: string | null
}

export type CreditInput = {
  /** The Faculty Mentor 1 row, or null if the abstract has no such mentor. */
  primaryMentor: PrimaryMentor | null
}

export type CreditOutput = {
  /** Department id → share. Has either 0 entries (needs review) or 1 entry
   *  with share=1. The shape is a map rather than a single id so callers'
   *  existing distribution loops keep working unchanged. */
  shares: Record<string, number>
  /** True when the abstract contributes to no department. Admin should see
   *  this count surfaced on the leaderboard card. */
  needsReview: boolean
}

export function computeDepartmentCredit(input: CreditInput): CreditOutput {
  const deptId = input.primaryMentor?.cvmbsDepartmentId ?? null
  if (!deptId) return { shares: {}, needsReview: true }
  return { shares: { [deptId]: 1 }, needsReview: false }
}

// ============================================
// Worked examples:
//
// 1. Faculty Mentor 1 is a MIP faculty:
//    { primaryMentor: { cvmbsDepartmentId: 'mip-id' } }
//    → { shares: { 'mip-id': 1 }, needsReview: false }
//
// 2. Faculty Mentor 1 is "Not listed" (no faculty_id):
//    { primaryMentor: { cvmbsDepartmentId: null } }
//    → { shares: {}, needsReview: true }
//
// 3. No Faculty Mentor 1 at all (legacy draft or malformed):
//    { primaryMentor: null }
//    → { shares: {}, needsReview: true }
// ============================================
