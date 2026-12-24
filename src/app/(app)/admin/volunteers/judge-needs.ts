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
 *
 * Signup matching:
 *   - The /judge form stores preferred_time_slots as ids (undergrad_poster,
 *     session_1, session_2) and preferred_formats as ids (oral,
 *     poster_regular, poster_undergrad).
 *   - A judge is in the "no preference" floater pool when they picked all
 *     three time slots AND every format their eligibility allows — i.e.
 *     fully flexible. These are counted separately from per-slot matches.
 */

type Slot = 'undergrad_poster' | 'session_1' | 'session_2'
type Format = 'oral' | 'poster_regular' | 'poster_undergrad'
type Eligibility = 'faculty' | 'advanced_trainee' | 'early_trainee'

const ALL_SLOTS: Slot[] = ['undergrad_poster', 'session_1', 'session_2']

const FORMATS_FOR_ELIGIBILITY: Record<Eligibility, Format[]> = {
  faculty: ['oral', 'poster_regular', 'poster_undergrad'],
  advanced_trainee: ['poster_regular', 'poster_undergrad'],
  early_trainee: ['poster_undergrad'],
}

const CATEGORY_RULES = {
  oral: {
    slots: ['session_1', 'session_2'] as Slot[],
    format: 'oral' as Format,
    eligibilities: ['faculty'] as Eligibility[],
  },
  undergrad: {
    slots: ['undergrad_poster'] as Slot[],
    format: 'poster_undergrad' as Format,
    eligibilities: ['faculty', 'advanced_trainee', 'early_trainee'] as Eligibility[],
  },
  session1: {
    slots: ['session_1'] as Slot[],
    format: 'poster_regular' as Format,
    eligibilities: ['faculty', 'advanced_trainee'] as Eligibility[],
  },
  session2: {
    slots: ['session_2'] as Slot[],
    format: 'poster_regular' as Format,
    eligibilities: ['faculty', 'advanced_trainee'] as Eligibility[],
  },
} as const

export type CategorySignups = {
  needed: number
  matching: number
}

export type NoPrefPool = {
  total: number
  faculty: number
  advanced: number
  early: number
}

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
  // Per-category signup matching (excludes no-preference floaters).
  oral: CategorySignups
  undergrad: CategorySignups
  session1: CategorySignups
  session2: CategorySignups
  // Fully-flexible pool — kept separate so these judges fill gaps last.
  noPreferencePool: NoPrefPool
}

export type JudgeForNeeds = {
  eligibility: string
  cancelled_at: string | null
  preferred_time_slots: string[] | null
  preferred_formats: string[] | null
}

export function computeJudgeNeeds({
  submissions,
  judges,
}: {
  submissions: Array<{
    classification: string | null
    session_preference: string | null
  }>
  judges: JudgeForNeeds[]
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

  // "No preference" = picked every time slot AND every format their
  // eligibility allows. These are the flexible floaters we assign last.
  const noPref: JudgeForNeeds[] = []
  const committed: JudgeForNeeds[] = []
  for (const j of active) {
    const slots = (j.preferred_time_slots ?? []) as string[]
    const fmts = (j.preferred_formats ?? []) as string[]
    const allSlots = ALL_SLOTS.every((s) => slots.includes(s))
    const eligibleFormats =
      FORMATS_FOR_ELIGIBILITY[j.eligibility as Eligibility] ?? []
    const allFormats =
      eligibleFormats.length > 0 &&
      eligibleFormats.every((f) => fmts.includes(f))
    if (allSlots && allFormats) noPref.push(j)
    else committed.push(j)
  }

  const noPreferencePool: NoPrefPool = {
    total: noPref.length,
    faculty: noPref.filter((j) => j.eligibility === 'faculty').length,
    advanced: noPref.filter((j) => j.eligibility === 'advanced_trainee').length,
    early: noPref.filter((j) => j.eligibility === 'early_trainee').length,
  }

  const matchCategory = (key: keyof typeof CATEGORY_RULES) => {
    const rule = CATEGORY_RULES[key]
    return committed.filter((j) => {
      if (!rule.eligibilities.includes(j.eligibility as Eligibility))
        return false
      const fmts = (j.preferred_formats ?? []) as string[]
      if (!fmts.includes(rule.format)) return false
      const slots = (j.preferred_time_slots ?? []) as string[]
      return rule.slots.some((s) => slots.includes(s))
    }).length
  }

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
    oral: { needed: judgesForOral, matching: matchCategory('oral') },
    undergrad: {
      needed: judgesForUndergrad,
      matching: matchCategory('undergrad'),
    },
    session1: { needed: judgesForS1, matching: matchCategory('session1') },
    session2: { needed: judgesForS2, matching: matchCategory('session2') },
    noPreferencePool,
  }
}
