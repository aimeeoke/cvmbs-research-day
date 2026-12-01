/**
 * Pure computation of how many judges we need for Research Day, given
 * the current submission set and whatever judges have already signed up.
 *
 * Capacity rules (per committee, Dec 2026):
 *   - Oral: 2 judges × 4 time slots = 8 total. Faculty only.
 *   - Undergrad poster session: each poster gets 2 judges, max 3 posters
 *     per judge.  Any eligibility except undergrad.
 *   - Session I / Session II poster: each poster gets 2 judges, max 5
 *     posters per judge.  Faculty or advanced trainee.
 *
 * Session breakdown assumptions:
 *   - Undergrads always present in the undergrad poster session.
 *   - 32 oral presenters pulled from non-undergrad pool, 16 per session.
 *   - "No preference" submissions split 50/50 across Session I / II.
 */

export type JudgeNeeds = {
  totalSubmissions: number
  undergrads: number
  nonUndergrads: number
  oralCount: number
  undergradPosters: number
  session1Posters: number
  session2Posters: number
  judgesForOral: number
  judgesForS1: number
  judgesForS2: number
  judgesForUndergrad: number
  totalJudgesNeeded: number
  currentSignups: number
  facultyCount: number
  advancedCount: number
  earlyCount: number
}

export function computeJudgeNeeds({
  submissions,
  judges,
}: {
  submissions: Array<{
    classification: string | null
    session_preference: string | null
  }>
  judges: Array<{
    eligibility: string
    cancelled_at: string | null
  }>
}): JudgeNeeds {
  const totalSubmissions = submissions.length
  const undergrads = submissions.filter(
    (s) => s.classification === 'Undergraduate Student'
  ).length
  const nonUndergrads = totalSubmissions - undergrads

  const oralCount = Math.min(32, nonUndergrads)
  const oralPerSession = oralCount / 2 // 16 per side when oralCount === 32

  const nonUndergradSubs = submissions.filter(
    (s) => s.classification !== 'Undergraduate Student'
  )
  const nuEarly = nonUndergradSubs.filter(
    (s) => s.session_preference === 'Early'
  ).length
  const nuLate = nonUndergradSubs.filter(
    (s) => s.session_preference === 'Late'
  ).length
  const nuNoPref = nonUndergradSubs.filter(
    (s) =>
      s.session_preference === 'No preference' ||
      s.session_preference == null
  ).length

  // Split "No preference" 50/50 across sessions for planning purposes.
  const s1Before = nuEarly + Math.floor(nuNoPref / 2)
  const s2Before = nuLate + Math.ceil(nuNoPref / 2)
  const session1Posters = Math.max(0, s1Before - oralPerSession)
  const session2Posters = Math.max(0, s2Before - oralPerSession)
  const undergradPosters = undergrads

  const judgesForOral = oralCount > 0 ? 8 : 0
  const judgesForS1 = Math.ceil((2 * session1Posters) / 5)
  const judgesForS2 = Math.ceil((2 * session2Posters) / 5)
  const judgesForUndergrad = Math.ceil((2 * undergradPosters) / 3)
  const totalJudgesNeeded =
    judgesForOral + judgesForS1 + judgesForS2 + judgesForUndergrad

  const active = judges.filter((j) => !j.cancelled_at)
  const currentSignups = active.length
  const facultyCount = active.filter((j) => j.eligibility === 'faculty').length
  const advancedCount = active.filter(
    (j) => j.eligibility === 'advanced_trainee'
  ).length
  const earlyCount = active.filter(
    (j) => j.eligibility === 'early_trainee'
  ).length

  return {
    totalSubmissions,
    undergrads,
    nonUndergrads,
    oralCount,
    undergradPosters,
    session1Posters,
    session2Posters,
    judgesForOral,
    judgesForS1,
    judgesForS2,
    judgesForUndergrad,
    totalJudgesNeeded,
    currentSignups,
    facultyCount,
    advancedCount,
    earlyCount,
  }
}
