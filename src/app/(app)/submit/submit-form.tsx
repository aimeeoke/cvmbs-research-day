'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, Loader2, Lock, RefreshCw, Save, Send } from 'lucide-react'
import type {
  PreferredPresentationType,
  SessionPreference,
  SubmissionStatus,
} from '@/lib/types/database'
import { RichTextEditor } from '@/components/rich-text-editor'
import {
  richTextCharCount,
  richTextIsEmpty,
  richTextWordCount,
} from '@/lib/rich-text'
import {
  AffiliationsPicker,
  CoauthorList,
  CvmbsMentorSlot,
  type CoauthorState,
  type FacultyOption,
  type MentorCvmbsState,
} from './submit-authors'
import {
  saveDraft,
  submitDraft,
  finalizeSubmission,
  type AuthorInput,
  type MentorSlot,
  type SubmissionInput,
  type UserAmbassadorCert,
} from './actions'
import {
  AuthorCertsSection,
  SectionHeader as AuthorCertsHeader,
  type AuthorRow,
} from './author-certs-section'
import { isNextRedirectError } from '@/lib/next-redirect'
import { timeForSession } from '@/lib/presentation-schedule'
import {
  ACHIEVEMENTS,
  type AchievementKey,
} from '@/lib/leaderboard/achievements-catalog'

type Department = { id: string; name: string; short_name?: string | null }

type Props = {
  submissionId: string
  status: SubmissionStatus
  initial: SubmissionInput
  /** Server snapshot of submissions.updated_at at page load. Passed back on
   *  every save so the server can detect "someone else edited this since you
   *  opened the form" and refuse to silently overwrite them. See the concurrency
   *  modal + sessionStorage stash logic below. */
  initialUpdatedAt: string
  departments: Department[]
  facultyOptions: FacultyOption[]
  editingLocked: boolean
  finalizeDeadline: string | null
  /** Submission close deadline. Gates whether the lock-related
   *  subtitle copy renders — kept hidden until we're past this date so
   *  submitters focused on drafting don't see premature "submissions lock
   *  automatically" messaging. */
  submissionClosesAt: string | null
  isSubmitter: boolean
  /** Admin read-only view — locks the form, hides mentor/edit banners, swaps header. */
  adminView?: boolean
  // Signed-in user's identity for the Green Labs cert section — the section
  // is scoped to this abstract's authors, but knowing which one is "you"
  // affects the Replace/Remove affordances.
  currentUser?: {
    profileId: string
    email: string
  } | null
  // Pre-fetched cert status for every email currently on the abstract (plus
  // the signed-in user's own email if they aren't on it). Keyed by lowercased
  // email. Null-value keys stay out; missing keys render as "not registered".
  initialAmbassadorCerts?: Record<string, UserAmbassadorCert>
  // Committee's final oral/poster assignment, surfaced once the admin has
  // released assignments on /admin/oral-review. When released + non-admin
  // view: the preferred-format radios lock and a banner shows the assignment.
  // When released + admin view: banner shows assignment, radios stay editable.
  // When not released: both are null/false and this section behaves as before.
  assignmentsReleased?: boolean
  assignedPresentationType?: 'Oral' | 'Poster' | null
  // Second release gate — set by admin once per-abstract session/time/#
  // assignments are finalized. When released, non-null session/# values
  // replace the "To be announced" placeholders in Presentation details.
  scheduleReleased?: boolean
  assignedSession?: string | null
  presentationNumber?: string | null
  // Pre-computed per-abstract badges (computed + attendance - overrides),
  // rendered as the "Stickers earned" section below Presentation details.
  // Empty array = no badges yet (common on fresh drafts).
  earnedAchievements?: AchievementKey[]
}

type PresenterFields = {
  id: string | null
  name: string
  email: string
  profile_id: string | null
  faculty_id: string | null
}

type FormState = {
  title: string
  abstract: string
  classification: string | null
  department_id: string | null
  program: string | null
  affiliations: string[]
  research_type: string | null
  research_stage: string | null
  funding: string | null
  preferred_presentation_type: PreferredPresentationType | null
  session_preference: SessionPreference | null
  previously_presented: boolean | null
  previous_format: 'Oral' | 'Poster' | null
  // 0, 1, 2, 3, or 4 (= "4 or more"). NULL on legacy drafts, visible as
  // an unselected radio group so returning submitters must answer.
  presenter_previous_rd_count: number | null
  presenter: PresenterFields
  mentor_cvmbs_1: MentorCvmbsState
  mentor_cvmbs_2: MentorCvmbsState
  // Mentor 3 — same shape as Mentors 1 & 2 (CVMBS picker ↔ free-text).
  // Serializes with mentor_slot='external' to reuse the existing DB CHECK
  // constraint. Semantically it's just "Mentor 3," not restricted to externals.
  mentor_3: MentorCvmbsState
  coauthors: CoauthorState[]
  // Printed-byline override. Persisted to submissions.byline. Empty string
  // means "no override" — UI falls back to the computed suggestion.
  byline: string
  // Accumulated ids of author rows the user explicitly removed this session.
  // Coauthor X button appends via onRemoveId; mentor slot clearing is detected
  // at serialize time and appended there. Sent to the server as removed_author_ids
  // so the diff-based save can distinguish intentional deletes from silent drops.
  removed_author_ids: string[]
}

const CLASSIFICATION_OPTIONS = [
  'DVM Student',
  'DVM/MBA Student',
  'DVM/MPH Student',
  'DVM/PhD Student',
  'MD Student',
  'MS Student',
  'MPH Student',
  'PhD Student',
  'Post-Baccalaureate',
  'Undergraduate Student',
  'Postdoc',
  'Resident',
  'Resident/PhD Student',
  'Resident/MS Student',
  'Veterinary Intern',
  'Research Staff',
  'Faculty',
] as const

const RESEARCH_TYPES = [
  'Foundational Research',
  'Translational Research',
  'Veterinary Clinical Research',
  'Social Sciences/Pedagogy Research',
] as const

const RESEARCH_STAGES = ['Early', 'Advanced'] as const

// Legacy separator that older drafts used to squeeze the External Mentor's
// affiliation into `display_name` before we had a real column. Kept for the
// load-side parse only — new writes go into `submission_authors.affiliation`
// via the 2026-09-29 migration.
const LEGACY_OTHER_MENTOR_SEP = ' · '

/** Build the default byline suggestion from the current form state. Order
 *  mirrors the printed-program convention: presenter → coauthors → Mentor 3
 *  → Faculty Mentor 2 → Faculty Mentor 1. Faculty-mentor rows pull the
 *  canonical name from the roster if linked.
 */
function computeSuggestedByline(
  state: FormState,
  facultyOptions: FacultyOption[]
): string {
  const parts: string[] = []
  const resolve = (m: MentorCvmbsState): string => {
    if (m.mode === 'picker' && m.faculty_id) {
      const hit = facultyOptions.find((f) => f.id === m.faculty_id)
      if (hit) return hit.full_name
    }
    return m.name.trim()
  }
  if (state.presenter.name.trim()) parts.push(state.presenter.name.trim())
  for (const c of state.coauthors) {
    const n = c.name.trim()
    if (n) parts.push(n)
  }
  const m3 = resolve(state.mentor_3)
  if (m3) parts.push(m3)
  const m2 = resolve(state.mentor_cvmbs_2)
  if (m2) parts.push(m2)
  const m1 = resolve(state.mentor_cvmbs_1)
  if (m1) parts.push(m1)
  return parts.filter(Boolean).join(', ')
}

const RESEARCH_STAGE_HINT =
  'Early = undergrad, post-bacc, or graduate student / resident with ≤ 2 years in the research program. ' +
  'Advanced = completed prelims and/or more than 2 years of research experience.'

const PRESENTATION_PREFS: PreferredPresentationType[] = [
  'Oral only',
  'Prefer oral',
  'Poster only',
  'No preference',
]

const SESSION_PREFS: { value: SessionPreference; label: string }[] = [
  { value: 'Undergraduate poster', label: 'Undergraduate poster (10:00–10:45 am)' },
  { value: 'Early', label: 'Early (11:00 am – 1:00 pm)' },
  { value: 'Late', label: 'Late (1:15 – 3:15 pm)' },
  { value: 'No preference', label: 'No preference' },
]

// Powers the First-Timer / Veteran badges on the 2027 Leaderboard.
// 4 is semantically "4 or more" so the picker stays short.
const PREVIOUS_RD_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: '0 (first time)' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4 or more' },
]

function deserialize(initial: SubmissionInput): FormState {
  const authors = [...initial.authors].sort((a, b) => a.position - b.position)
  const presenterRow = authors.find((a) => a.is_presenter)
  const mentorRows = authors.filter((a) => a.is_mentor)
  const coauthorRows = authors.filter((a) => !a.is_presenter && !a.is_mentor)

  const { cvmbs1Row, cvmbs2Row, externalRow } = resolveMentorSlots(mentorRows)

  return {
    title: initial.title,
    abstract: initial.abstract,
    classification: initial.classification,
    department_id: initial.department_id,
    program: initial.program,
    affiliations: initial.affiliations,
    research_type: initial.research_type,
    research_stage: initial.research_stage,
    funding: initial.funding,
    preferred_presentation_type: initial.preferred_presentation_type,
    session_preference: initial.session_preference,
    previously_presented: initial.previously_presented,
    previous_format: initial.previous_format,
    presenter_previous_rd_count: initial.presenter_previous_rd_count,
    presenter: {
      id: presenterRow?.id ?? null,
      name: presenterRow?.display_name ?? '',
      email: presenterRow?.email ?? '',
      profile_id: presenterRow?.profile_id ?? null,
      faculty_id: presenterRow?.faculty_id ?? null,
    },
    // Default to the CVMBS faculty picker so people don't rush past the
    // autocomplete and type a name that's actually in the roster. We only fall
    // back to 'not_listed' when an existing row was previously saved that way
    // (no faculty_id set).
    mentor_cvmbs_1: {
      id: cvmbs1Row?.id ?? null,
      mode: cvmbs1Row && !cvmbs1Row.faculty_id ? 'not_listed' : 'picker',
      faculty_id: cvmbs1Row?.faculty_id ?? null,
      name: cvmbs1Row?.display_name ?? '',
      department_id: cvmbs1Row?.department_id ?? null,
      affiliation: cvmbs1Row?.affiliation ?? '',
      email: cvmbs1Row?.email ?? '',
    },
    mentor_cvmbs_2: {
      id: cvmbs2Row?.id ?? null,
      mode: cvmbs2Row && !cvmbs2Row.faculty_id ? 'not_listed' : 'picker',
      faculty_id: cvmbs2Row?.faculty_id ?? null,
      name: cvmbs2Row?.display_name ?? '',
      department_id: cvmbs2Row?.department_id ?? null,
      affiliation: cvmbs2Row?.affiliation ?? '',
      email: cvmbs2Row?.email ?? '',
    },
    mentor_3: loadMentor3(externalRow ?? null),
    coauthors: coauthorRows.map((c, i) => ({
      id: c.id ?? null,
      key: `co-load-${i}`,
      name: c.display_name ?? '',
      department_id: c.department_id ?? null,
      affiliation: c.affiliation ?? '',
      email: c.email ?? '',
    })),
    byline: initial.byline ?? '',
    removed_author_ids: [],
  }
}

/**
 * Figure out which mentor row goes into which slot. New rows carry an explicit
 * `mentor_slot` tag (set by the serializer below + persisted by the server
 * action). Legacy rows don't have the tag, so we fall back to the old
 * position-based heuristic for untagged mentors only.
 */
function resolveMentorSlots(mentorRows: AuthorInput[]): {
  cvmbs1Row: AuthorInput | null
  cvmbs2Row: AuthorInput | null
  externalRow: AuthorInput | null
} {
  const tagged = {
    cvmbs1Row: mentorRows.find((m) => m.mentor_slot === 'cvmbs_1') ?? null,
    cvmbs2Row: mentorRows.find((m) => m.mentor_slot === 'cvmbs_2') ?? null,
    externalRow: mentorRows.find((m) => m.mentor_slot === 'external') ?? null,
  }
  const untagged = mentorRows.filter((m) => !m.mentor_slot)
  if (untagged.length === 0) return tagged

  // Legacy fallback — mirror what the pre-10-16 code did: the Other Mentor row
  // is the first untagged non-faculty mentor with any affiliation data (or the
  // legacy " · " marker in display_name). Everything else is CVMBS, with the
  // highest-position row becoming Faculty Mentor 1.
  const legacyExternal =
    tagged.externalRow ??
    untagged.find(
      (m) =>
        !m.faculty_id &&
        (!!m.affiliation ||
          !!m.department_id ||
          (m.display_name ?? '').includes(LEGACY_OTHER_MENTOR_SEP))
    ) ??
    null
  const cvmbsLegacy = untagged.filter((m) => m !== legacyExternal)
  // reverse() so the highest-position legacy CVMBS row fills whichever tagged
  // slot is still empty (Mentor 1 first, then Mentor 2).
  const legacyReversed = [...cvmbsLegacy].reverse()
  let cvmbs1 = tagged.cvmbs1Row
  let cvmbs2 = tagged.cvmbs2Row
  for (const row of legacyReversed) {
    if (!cvmbs1) cvmbs1 = row
    else if (!cvmbs2) cvmbs2 = row
    // 3+ legacy mentors shouldn't happen (external is 1, cvmbs is 2); if it
    // does, extras are dropped silently rather than overflowing a slot.
  }
  return {
    cvmbs1Row: cvmbs1,
    cvmbs2Row: cvmbs2,
    externalRow: legacyExternal,
  }
}

function serializeAuthors(state: FormState): {
  authors: AuthorInput[]
  removedIds: string[]
} {
  const authors: AuthorInput[] = []
  // Start from the ids already accumulated via coauthor X button clicks.
  const removedIds: string[] = [...state.removed_author_ids]
  let pos = 1
  const push = (row: Omit<AuthorInput, 'position'>) => {
    authors.push({ ...row, position: pos++ })
  }

  if (state.presenter.name.trim()) {
    push({
      id: state.presenter.id,
      profile_id: state.presenter.profile_id,
      faculty_id: state.presenter.faculty_id,
      display_name: state.presenter.name.trim(),
      email: state.presenter.email.trim() || null,
      // Presenter's dept lives on the parent submission row, not the author row.
      department_id: null,
      affiliation: null,
      is_presenter: true,
      is_mentor: false,
      mentor_slot: null,
    })
  } else if (state.presenter.id) {
    // Presenter slot was loaded from DB but name has been cleared — treat as
    // an intentional removal on a draft save.
    removedIds.push(state.presenter.id)
  }

  for (const c of state.coauthors) {
    if (c.name.trim()) {
      push({
        id: c.id,
        profile_id: null,
        faculty_id: null,
        display_name: c.name.trim(),
        email: c.email.trim().toLowerCase() || null,
        department_id: c.department_id,
        affiliation: c.affiliation.trim() || null,
        is_presenter: false,
        is_mentor: false,
        mentor_slot: null,
      })
    } else if (c.id && !removedIds.includes(c.id)) {
      // Name blanked on a row that was loaded from DB and not yet X'd — still
      // treat as a removal so the server doesn't see it as "unaccounted".
      removedIds.push(c.id)
    }
  }

  // Mentor byline order: Mentor 3 → Faculty Mentor 2 → Faculty Mentor 1
  // (Faculty Mentor 1 ends up in the last byline position). All three slots
  // now share the same picker/not-listed shape.
  const mentorSlots: Array<{ state: MentorCvmbsState; slot: MentorSlot }> = [
    { state: state.mentor_3, slot: 'external' },
    { state: state.mentor_cvmbs_2, slot: 'cvmbs_2' },
    { state: state.mentor_cvmbs_1, slot: 'cvmbs_1' },
  ]
  for (const { state: m, slot } of mentorSlots) {
    const hasName = m.name.trim().length > 0
    const hasFaculty = m.mode === 'picker' && !!m.faculty_id
    if (hasName || hasFaculty) {
      push({
        id: m.id,
        profile_id: null,
        faculty_id: m.mode === 'picker' ? m.faculty_id : null,
        display_name: m.name.trim() || null,
        // Not-listed carries a user-typed email; picker mode leaves it null
        // (faculty roster is the source of truth for linked faculty emails).
        email: m.mode === 'not_listed'
          ? (m.email.trim().toLowerCase() || null)
          : null,
        // Only carry dept when the person typed a name (not_listed); when
        // linked via the picker the dept comes from the linked faculty row.
        department_id: m.mode === 'not_listed' ? m.department_id : null,
        // Not-listed also carries free-text affiliation now (Non-CSU / Other
        // CSU program). Picker-linked faculty leave this null — their dept
        // lives on the faculty row.
        affiliation:
          m.mode === 'not_listed' ? m.affiliation.trim() || null : null,
        is_presenter: false,
        is_mentor: true,
        mentor_slot: slot,
      })
    } else if (m.id) {
      // Slot was loaded from DB but is now empty — intentional removal.
      removedIds.push(m.id)
    }
  }

  return { authors, removedIds }
}

// Load Mentor 3 from a saved row. Shares shape with Mentors 1 & 2 now; legacy
// rows that used 'external' slot and had no faculty_id come in as not_listed.
// Older rows stuffed affiliation into display_name with " · " — still parsed.
function loadMentor3(row: AuthorInput | null): MentorCvmbsState {
  if (!row) {
    return {
      id: null,
      mode: 'picker',
      faculty_id: null,
      name: '',
      department_id: null,
      affiliation: '',
      email: '',
    }
  }
  const raw = row.display_name ?? ''
  const email = row.email ?? ''
  const hasFacultyLink = !!row.faculty_id
  const hasNewShape = !!row.affiliation || !!row.department_id
  if (hasFacultyLink) {
    return {
      id: row.id ?? null,
      mode: 'picker',
      faculty_id: row.faculty_id,
      name: raw,
      department_id: null,
      affiliation: '',
      email: '',
    }
  }
  if (hasNewShape) {
    return {
      id: row.id ?? null,
      mode: 'not_listed',
      faculty_id: null,
      name: raw,
      department_id: row.department_id ?? null,
      affiliation: row.affiliation ?? '',
      email,
    }
  }
  // Pre-migration row with legacy " · " affiliation suffix in display_name.
  const idx = raw.indexOf(LEGACY_OTHER_MENTOR_SEP)
  if (idx === -1) {
    return {
      id: row.id ?? null,
      mode: 'not_listed',
      faculty_id: null,
      name: raw,
      department_id: null,
      affiliation: '',
      email,
    }
  }
  return {
    id: row.id ?? null,
    mode: 'not_listed',
    faculty_id: null,
    name: raw.slice(0, idx),
    department_id: null,
    affiliation: raw.slice(idx + LEGACY_OTHER_MENTOR_SEP.length),
    email,
  }
}

/**
 * Flatten the form's author state into the shape the Green Labs cert section
 * expects. Only authors with a name make it in — empty slots are hidden.
 * Emails come from the state directly for coauthors + mentors, from the
 * faculty roster for linked CVMBS mentors (via facultyOptions lookup).
 */
function splitName(full: string): { first: string | null; last: string | null } {
  const parts = full.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { first: null, last: null }
  if (parts.length === 1) return { first: parts[0], last: null }
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] }
}

function computeAuthorRows(
  state: FormState,
  facultyOptions: FacultyOption[]
): AuthorRow[] {
  const rows: AuthorRow[] = []

  if (state.presenter.name.trim()) {
    const { first, last } = splitName(state.presenter.name)
    rows.push({
      key: 'presenter',
      name: state.presenter.name.trim(),
      email: state.presenter.email.trim(),
      roleLabel: 'Presenter',
      firstName: first,
      lastName: last,
    })
  }

  state.coauthors.forEach((c, i) => {
    if (!c.name.trim()) return
    const { first, last } = splitName(c.name)
    rows.push({
      key: `co-${i}-${c.key}`,
      name: c.name.trim(),
      email: c.email.trim(),
      roleLabel: 'Coauthor',
      firstName: first,
      lastName: last,
    })
  })

  const mentorSlots: [MentorCvmbsState, string][] = [
    [state.mentor_cvmbs_1, 'mentor-cvmbs-1'],
    [state.mentor_cvmbs_2, 'mentor-cvmbs-2'],
    [state.mentor_3, 'mentor-3'],
  ]
  for (const [m, key] of mentorSlots) {
    if (!m.name.trim() && !(m.mode === 'picker' && m.faculty_id)) continue
    const linkedFaculty =
      m.mode === 'picker' && m.faculty_id
        ? facultyOptions.find((f) => f.id === m.faculty_id) ?? null
        : null
    const email =
      m.mode === 'picker'
        ? linkedFaculty?.email ?? ''
        : m.email.trim()
    const displayName = m.name.trim() || linkedFaculty?.full_name || ''
    const { first, last } = splitName(displayName)
    rows.push({
      key,
      name: displayName,
      email,
      roleLabel: 'Mentor',
      firstName: first,
      lastName: last,
    })
  }

  return rows
}

function validate(state: FormState): string | null {
  if (richTextIsEmpty(state.title)) return 'Add a title before submitting.'
  if (richTextIsEmpty(state.abstract)) return 'Add the abstract body before submitting.'
  if (!state.department_id && !state.program?.trim())
    return 'Pick a Department or enter a Program in the Presenter section.'
  if (!state.presenter.name.trim())
    return 'Presenter name is required.'
  if (!state.presenter.email.trim())
    return 'Presenter email is required.'
  const mentorSlots: MentorCvmbsState[] = [
    state.mentor_cvmbs_1,
    state.mentor_cvmbs_2,
    state.mentor_3,
  ]
  const namedMentors = mentorSlots.filter(
    (m) => m.name.trim().length > 0 || (m.mode === 'picker' && !!m.faculty_id)
  )
  if (namedMentors.length === 0)
    return 'Add at least one mentor (Faculty Mentor 1, Faculty Mentor 2, or Mentor 3).'

  // Free-text mentors need an email so we can reach them for abstract review.
  for (const [idx, slot] of [
    ['Faculty Mentor 1', state.mentor_cvmbs_1] as const,
    ['Faculty Mentor 2', state.mentor_cvmbs_2] as const,
    ['Mentor 3', state.mentor_3] as const,
  ].entries()) {
    const [label, m] = slot
    const hasName = m.name.trim().length > 0
    const hasPickerLink = m.mode === 'picker' && !!m.faculty_id
    if (!hasName && !hasPickerLink) continue
    // Typed a name in picker mode but didn't actually pick from the roster.
    if (m.mode === 'picker' && hasName && !m.faculty_id) {
      return `"${m.name.trim()}" is in the ${label} slot but wasn't picked from the CVMBS roster. Click a suggestion in the dropdown, or switch to "Not listed — type name" and enter an email.`
    }
    if (m.mode === 'not_listed' && !m.email.trim()) {
      return `${label} is set to "Not listed" — add an email so this mentor can be reached to review the abstract.`
    }
    // Keep TS happy — idx is unused but destructuring forces the array shape.
    void idx
  }

  if (!state.research_type)
    return 'Pick a research type (Foundational / Translational / Veterinary Clinical / Social Sciences-Pedagogy).'
  if (!state.research_stage)
    return 'Pick a research stage (Early or Advanced).'
  if (!state.preferred_presentation_type)
    return 'Pick a preferred presentation type (Oral only / Prefer oral / Poster only / No preference).'
  if (state.presenter_previous_rd_count === null)
    return 'Pick how many previous CVMBS Research Days the presenter has attended (bottom of Preferences).'
  return null
}

export function SubmitForm(props: Props) {
  const router = useRouter()
  const [state, setState] = useState<FormState>(() => deserialize(props.initial))
  const [status, setStatus] = useState<SubmissionStatus>(props.status)
  const [isPending, startTransition] = useTransition()
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  // Concurrency check — serverUpdatedAt is the snapshot we compare against on
  // save. Updated after every successful save so chained saves don't falsely
  // trigger the stale modal.
  const [serverUpdatedAt, setServerUpdatedAt] = useState(props.initialUpdatedAt)
  const [staleModalOpen, setStaleModalOpen] = useState(false)
  // Set on mount if a prior session stashed in-flight edits here before a
  // conflict-forced reload. The banner lets the user restore or discard.
  const [stashedState, setStashedState] = useState<FormState | null>(null)

  const stashKey = `cvmbs-submit-stash-${props.submissionId}`

  // Sync in-browser sessionStorage into React state after hydration. This is
  // intrinsically client-only — reading in a render body or lazy initializer
  // would either break SSR or cause a hydration mismatch. The setState-in-effect
  // rule doesn't have a cleaner alternative for one-shot external-storage reads,
  // so it's suppressed with intent documented below.
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(stashKey)
      if (!raw) return
      const parsed = JSON.parse(raw) as FormState
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot sync from sessionStorage, no server-safe alternative
      setStashedState(parsed)
    } catch {
      // Corrupt stash — drop it rather than crash the page.
      window.sessionStorage.removeItem(stashKey)
    }
  }, [stashKey])

  // Admins can edit any submission regardless of status; only the submitter
  // view honors the finalize deadline + finalized/withdrawn lock.
  const disabled = props.adminView
    ? false
    : props.editingLocked ||
      status === 'finalized' ||
      status === 'withdrawn'

  // Mentors + presenters are allowed to edit their author list through
  // the finalize deadline (events.finalize_deadline_at). The Dec 14 PM author-wipe bug was
  // fixed at its root — the picker/presenter inputs no longer clear
  // faculty_id / profile_id on every keystroke — and a server-side
  // safety net skips the wholesale author replace if the incoming list
  // is empty while the DB still has rows. Classification remains locked
  // for non-submitter non-admin viewers (presenter-identity field the
  // submitter owns); Department / Program / Affiliations stay open
  // because many presenters still have those blank and mentors are
  // helping fill them in.
  const classificationLocked =
    !props.adminView && !props.isSubmitter

  // Preferred-format radios: locked for mentors (submitter owns the
  // presenter's expressed preference) and locked for everyone post-
  // release (committee decision supersedes preference). Admin always
  // editable.
  const preferredLocked =
    !props.adminView &&
    (!props.isSubmitter || !!props.assignmentsReleased)

  const patch = (p: Partial<FormState>) => setState((s) => ({ ...s, ...p }))

  const toSubmissionInput = (s: FormState): SubmissionInput => {
    const { authors, removedIds } = serializeAuthors(s)
    return {
      title: s.title,
      abstract: s.abstract,
      classification: s.classification,
      department_id: s.department_id,
      program: s.program,
      research_type: s.research_type,
      research_stage: s.research_stage,
      funding: s.funding,
      affiliations: s.affiliations,
      preferred_presentation_type: s.preferred_presentation_type,
      session_preference: s.session_preference,
      previously_presented: s.previously_presented,
      previous_format: s.previous_format,
      presenter_previous_rd_count: s.presenter_previous_rd_count,
      byline: s.byline.trim() === '' ? null : s.byline.trim(),
      authors,
      removed_author_ids: removedIds,
    }
  }

  const run = (
    fn: (
      id: string,
      input: SubmissionInput,
      clientUpdatedAt: string
    ) => Promise<{ ok: true; updatedAt: string }>,
    nextStatus: SubmissionStatus,
    successText: string,
    flash: 'saved' | 'submitted' | 'finalized' | null
  ) => {
    startTransition(async () => {
      try {
        const result = await fn(
          props.submissionId,
          toSubmissionInput(state),
          serverUpdatedAt
        )
        setServerUpdatedAt(result.updatedAt)
        setStatus(nextStatus)
        // Submitters bounce back to the portal so the status pill is the
        // feedback ("Draft saved" / "Submitted") — much higher confidence
        // than a banner on a page that looks otherwise identical. Admins
        // stay on their edit page so they can keep working.
        if (!props.adminView && flash) {
          router.push(`/abstracts?flash=${flash}&id=${props.submissionId}`)
          return
        }
        setBanner({ tone: 'success', text: successText })
      } catch (e) {
        // If the session expired mid-action, requireUser() inside the server
        // action calls redirect('/login') — let that propagate so Next can
        // actually navigate. Otherwise the error banner would briefly show
        // "NEXT_REDIRECT" before the redirect completes.
        if (isNextRedirectError(e)) throw e
        // Stale snapshot — another editor saved between page load and this
        // save. Stash the user's in-flight form state so the forced reload
        // doesn't lose their keystrokes; a restore banner on the reloaded
        // page lets them merge their edits back in on top of the fresh data.
        if (e instanceof Error && e.message.startsWith('SUBMISSION_STALE')) {
          try {
            window.sessionStorage.setItem(stashKey, JSON.stringify(state))
          } catch {
            // Storage full / blocked — the modal still opens; the user just
            // won't have an auto-restore offer after reload.
          }
          setStaleModalOpen(true)
          return
        }
        setBanner({
          tone: 'error',
          text: e instanceof Error ? e.message : 'Something went wrong. Try again?',
        })
      }
    })
  }

  const onSaveDraft = () => {
    setBanner(null)
    run(saveDraft, status === 'draft' ? 'draft' : status, 'Draft saved.', 'saved')
  }

  const onSubmit = () => {
    setBanner(null)
    const err = validate(state)
    if (err) {
      setBanner({ tone: 'error', text: err })
      return
    }
    run(
      submitDraft,
      'submitted',
      'Submitted. You can keep editing until the deadline.',
      'submitted'
    )
  }

  const onFinalize = () => {
    setBanner(null)
    const err = validate(state)
    if (err) {
      setBanner({ tone: 'error', text: err })
      return
    }
    if (
      !window.confirm(
        'Finalize this submission? Once finalized you can no longer edit it. Continue?'
      )
    )
      return
    run(finalizeSubmission, 'finalized', 'Submission finalized and locked.', 'finalized')
  }

  const bylineSuggestion = computeSuggestedByline(state, props.facultyOptions)
  const authorRows = computeAuthorRows(state, props.facultyOptions)

  const onRestoreStash = () => {
    if (!stashedState) return
    setState(stashedState)
    try {
      window.sessionStorage.removeItem(stashKey)
    } catch {
      // Ignore — the banner will disappear from state either way.
    }
    setStashedState(null)
    setBanner({
      tone: 'success',
      text:
        'Your unsaved changes have been restored. Review them, then Save draft to try again.',
    })
  }

  const onDiscardStash = () => {
    try {
      window.sessionStorage.removeItem(stashKey)
    } catch {
      // Ignore — the banner disappears from state either way.
    }
    setStashedState(null)
  }

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
      {staleModalOpen && <StaleConflictModal />}
      {props.adminView ? (
        <AdminViewHeader status={status} />
      ) : (
        <StatusHeader
          status={status}
          finalizeDeadline={props.finalizeDeadline}
          submissionClosesAt={props.submissionClosesAt}
          editingLocked={props.editingLocked}
        />
      )}

      {stashedState && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <strong>Unsaved changes from a conflict.</strong>{' '}
            Someone else saved this abstract while you were editing. Your
            previous edits are stashed locally — restore them to merge on top
            of the fresh data, or discard them.
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={onRestoreStash}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
            >
              Restore my changes
            </button>
            <button
              type="button"
              onClick={onDiscardStash}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400 bg-white text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {!props.adminView && !props.isSubmitter && !disabled && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          You&apos;re editing this abstract as a mentor or presenter — the changes save
          against the submission owned by whoever originally created it.
        </div>
      )}

      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <p>
          <strong>Presenters can only present once.</strong> Because of space and time
          constraints, each presenter is limited to a single abstract. If more than one
          abstract is created for the same presenter, only the first one submitted will
          be accepted.
        </p>
      </div>

      {banner && (
        <div
          className={`rounded-md border px-3 py-2 text-sm ${
            banner.tone === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      <Section
        title="Presenter"
        hint="Who's actually presenting on the day. Drives assignments and program credit."
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <Field
            label="Full name (First Last)"
            required
            hint="Include middle initial only if used professionally."
          >
            <input
              type="text"
              value={state.presenter.name}
              disabled={disabled}
              onChange={(e) =>
                patch({
                  presenter: {
                    ...state.presenter,
                    name: e.target.value,
                    // Keep profile_id / faculty_id intact while typing.
                    // Clearing them on every keystroke was the Dec 14 PM
                    // wipe bug: a backspace in the name input cleared the
                    // id, and an empty name+empty id row gets dropped by
                    // serializeAuthors. The user can still unlink
                    // explicitly by emptying the name entirely (handled
                    // below in serializeAuthors) or admin-overriding.
                  },
                })
              }
              placeholder="e.g. Jane A. Doe"
              className={inputClass}
            />
          </Field>
          <Field
            label="Email"
            required
            hint="Used to notify the presenter of format and slot assignments."
          >
            <input
              type="email"
              value={state.presenter.email}
              disabled={disabled}
              onChange={(e) =>
                patch({ presenter: { ...state.presenter, email: e.target.value } })
              }
              placeholder="presenter@colostate.edu"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Classification">
            <select
              value={state.classification ?? ''}
              disabled={disabled || classificationLocked}
              onChange={(e) => patch({ classification: e.target.value || null })}
              className={inputClass}
            >
              <option value="">Select…</option>
              {CLASSIFICATION_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Department"
            hint="Leave blank if the presenter isn't in a CVMBS department."
          >
            <select
              value={state.department_id ?? ''}
              disabled={disabled}
              onChange={(e) => patch({ department_id: e.target.value || null })}
              className={inputClass}
            >
              <option value="">Select…</option>
              {props.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field
          label="Program"
          hint="If not in a CVMBS department, name the program (e.g. Cell & Molecular Biology, One Health, undergraduate major)."
        >
          <input
            type="text"
            value={state.program ?? ''}
            disabled={disabled}
            onChange={(e) => patch({ program: e.target.value || null })}
            className={inputClass}
          />
        </Field>
        <Field
          label="Affiliations"
          hint="Centers, institutes, labs, programs, or training grants that support this work. Pick all that apply — each one unlocks a new badge on the Leaderboard."
        >
          <AffiliationsPicker
            value={state.affiliations}
            onChange={(next) => patch({ affiliations: next })}
            disabled={disabled}
          />
        </Field>
      </Section>

      <Section
        title="Mentors"
        hint="List up to three mentors. These names unlock the ability for each mentor to log in and review the abstract. Pick from the CVMBS roster when you can — that auto-captures their email for the review invitation. Otherwise toggle to &ldquo;Not listed&rdquo; and type the mentor&apos;s name, email, and affiliation."
      >
        <CvmbsMentorSlot
          label="Faculty Mentor 1"
          required
          value={state.mentor_cvmbs_1}
          onChange={(p) =>
            patch({ mentor_cvmbs_1: { ...state.mentor_cvmbs_1, ...p } })
          }
          facultyOptions={props.facultyOptions}
          departments={props.departments}
          disabled={disabled}
        />
        <CvmbsMentorSlot
          label="Faculty Mentor 2 (optional)"
          value={state.mentor_cvmbs_2}
          onChange={(p) =>
            patch({ mentor_cvmbs_2: { ...state.mentor_cvmbs_2, ...p } })
          }
          facultyOptions={props.facultyOptions}
          departments={props.departments}
          disabled={disabled}
        />
        <CvmbsMentorSlot
          label="Mentor 3 (optional)"
          value={state.mentor_3}
          onChange={(p) => patch({ mentor_3: { ...state.mentor_3, ...p } })}
          facultyOptions={props.facultyOptions}
          departments={props.departments}
          disabled={disabled}
        />
      </Section>

      <Section title="Research classification">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Research type">
            <select
              value={state.research_type ?? ''}
              disabled={disabled}
              onChange={(e) => patch({ research_type: e.target.value || null })}
              className={inputClass}
            >
              <option value="">Select…</option>
              {RESEARCH_TYPES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Research stage" hint={RESEARCH_STAGE_HINT}>
            <select
              value={state.research_stage ?? ''}
              disabled={disabled}
              onChange={(e) => patch({ research_stage: e.target.value || null })}
              className={inputClass}
            >
              <option value="">Select…</option>
              {RESEARCH_STAGES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      <Section title="Title">
        <Field
          label="Abstract title"
          required
          hint="Use Title Case for the abstract title. Do not enter it in ALL CAPS. Use the Italic button (or Ctrl+I) for species names — e.g. E. coli. Superscripts and subscripts work too."
        >
          <RichTextEditor
            value={state.title}
            disabled={disabled}
            onChange={(html) => patch({ title: html })}
            multiline={false}
            ariaLabel="Abstract title"
          />
        </Field>
      </Section>

      <Section
        title="Coauthors"
        hint="Anyone besides the presenter and mentors — collaborators, lab members, external coauthors. Email is optional but enables Green Labs Ambassador cert credit for that coauthor."
      >
        <CoauthorList
          value={state.coauthors}
          onChange={(next) => patch({ coauthors: next })}
          onRemoveId={(id) =>
            patch({ removed_author_ids: [...state.removed_author_ids, id] })
          }
          departments={props.departments}
          disabled={disabled}
        />
      </Section>

      <Section
        title="Byline"
        hint="This is the exact author line that will appear in the printed program / abstract directory. We&apos;ve pre-filled a suggestion based on your Presenter, Coauthors, and Mentors — you can edit it freely (reorder, drop names, add external collaborators, etc.). The Mentors section above still controls who can log in to review the abstract."
      >
        <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
            Current suggestion (from Presenter + Coauthors + Mentors)
          </div>
          <div className="text-sm text-gray-800">
            {bylineSuggestion || (
              <span className="italic text-gray-500">
                Fill Presenter and Mentors above and the suggestion will appear here.
              </span>
            )}
          </div>
        </div>
        <Field label="Byline (as it will print)">
          <textarea
            value={state.byline}
            disabled={disabled}
            onChange={(e) => patch({ byline: e.target.value })}
            placeholder={
              bylineSuggestion
                ? 'Byline will auto-fill from the suggestion if left blank.'
                : 'Jane A. Doe, Ana Clara Bobadilla, Jozsef Vigh'
            }
            rows={2}
            className={`${inputClass} font-serif`}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => patch({ byline: bylineSuggestion })}
              disabled={disabled || !bylineSuggestion}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gray-300 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Reset to suggestion
            </button>
            {state.byline.trim() === '' && bylineSuggestion && (
              <span className="text-xs text-gray-500 italic">
                (Empty — the directory will fall back to the suggestion above.)
              </span>
            )}
          </div>
        </Field>
      </Section>

      {props.currentUser && !props.adminView && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6 space-y-4">
          <AuthorCertsHeader />
          <AuthorCertsSection
            authors={authorRows}
            initialCerts={props.initialAmbassadorCerts ?? {}}
            currentUserId={props.currentUser.profileId}
            currentUserEmail={props.currentUser.email}
            disabled={disabled}
          />
        </section>
      )}

      <Section title="Abstract">
        <Field
          label="Abstract body"
          required
          hint="Aim for ~250–500 words. Paste from Word — italics for species names, sub/superscripts, Greek letters (α, β, μ), and math symbols all come through."
        >
          <RichTextEditor
            value={state.abstract}
            disabled={disabled}
            onChange={(html) => patch({ abstract: html })}
            minRows={10}
            ariaLabel="Abstract body"
          />
          <AbstractCount html={state.abstract} />
        </Field>
      </Section>

      <Section title="Funding">
        <Field
          label="Funding acknowledgement"
          hint="Grants, foundations, or sponsors to credit."
        >
          <input
            type="text"
            value={state.funding ?? ''}
            disabled={disabled}
            onChange={(e) => patch({ funding: e.target.value || null })}
            className={inputClass}
          />
        </Field>
      </Section>

      <Section title="Preferences">
        {preferredLocked ? (
          <p className="text-xs text-gray-500 italic">
            Preferred format is locked. Your committee-assigned format
            appears in <strong>Presentation details</strong> below.
          </p>
        ) : (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <strong>There are only 32 oral presentation slots.</strong> Individuals who
            have not previously given an oral presentation will be prioritized in format
            assignment.
          </div>
        )}
        <Field label="Preferred presentation type">
          <div className="flex flex-wrap gap-2">
            {PRESENTATION_PREFS.map((p) => (
              <RadioButton
                key={p}
                name="preferred_presentation_type"
                value={p}
                checked={state.preferred_presentation_type === p}
                disabled={disabled || preferredLocked}
                onChange={() => patch({ preferred_presentation_type: p })}
                label={p}
              />
            ))}
          </div>
        </Field>
        <Field label="Session preference">
          <div className="flex flex-wrap gap-2">
            {SESSION_PREFS.map((p) => (
              <RadioButton
                key={p.value}
                name="session_preference"
                value={p.value}
                checked={state.session_preference === p.value}
                disabled={disabled}
                onChange={() => patch({ session_preference: p.value })}
                label={p.label}
              />
            ))}
          </div>
        </Field>
        <Field label="How many previous CVMBS Research Days have you presented at?" required>
          <div className="flex flex-wrap gap-2">
            {PREVIOUS_RD_OPTIONS.map((opt) => {
              const checked = state.presenter_previous_rd_count === opt.value
              return (
                <RadioButton
                  key={opt.value}
                  name="presenter_previous_rd_count"
                  value={String(opt.value)}
                  checked={checked}
                  disabled={disabled}
                  onChange={() =>
                    patch({
                      presenter_previous_rd_count: opt.value,
                      previously_presented: opt.value > 0,
                      // Format only applies when count > 0; wipe it otherwise.
                      previous_format: opt.value > 0 ? state.previous_format : null,
                    })
                  }
                  label={opt.label}
                />
              )
            })}
          </div>
        </Field>
        {state.presenter_previous_rd_count !== null &&
          state.presenter_previous_rd_count > 0 && (
          <Field label="If yes, in what format?">
            <div className="flex gap-2">
              <RadioButton
                name="previous_format"
                value="Oral"
                checked={state.previous_format === 'Oral'}
                disabled={disabled}
                onChange={() => patch({ previous_format: 'Oral' })}
                label="Oral"
              />
              <RadioButton
                name="previous_format"
                value="Poster"
                checked={state.previous_format === 'Poster'}
                disabled={disabled}
                onChange={() => patch({ previous_format: 'Poster' })}
                label="Poster"
              />
            </div>
          </Field>
        )}
      </Section>

      <PresentationDetailsSection
        assignmentsReleased={!!props.assignmentsReleased}
        assignedPresentationType={props.assignedPresentationType ?? null}
        scheduleReleased={!!props.scheduleReleased}
        assignedSession={props.assignedSession ?? null}
        presentationNumber={props.presentationNumber ?? null}
      />

      {props.earnedAchievements !== undefined && (
        <EarnedStickersSection earned={props.earnedAchievements} />
      )}

      {!disabled && (
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-end pt-2 border-t border-gray-200">
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={isPending}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-gray-300 bg-white text-gray-800 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            Save draft
          </button>
          {status !== 'submitted' && (
            <button
              type="button"
              onClick={onSubmit}
              disabled={isPending}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-[#1E4D2B] text-white text-sm font-semibold hover:bg-[#163d22] disabled:opacity-50"
            >
              <Send size={16} />
              Submit draft
            </button>
          )}
          {(props.adminView || status === 'submitted') && (
            <button
              type="button"
              onClick={onFinalize}
              disabled={isPending}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-[#1E4D2B] text-[#1E4D2B] text-sm font-semibold hover:bg-[#1E4D2B]/5 disabled:opacity-50"
            >
              <Lock size={16} />
              Finalize &amp; lock
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function StaleConflictModal() {
  // Blocking overlay — the only affordance is Reload. Backdrop clicks are
  // intentionally inert so a stray click can't dismiss the conflict warning
  // and leave the user editing stale data.
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stale-modal-title"
    >
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle
            size={24}
            className="text-amber-600 shrink-0 mt-0.5"
            aria-hidden
          />
          <div>
            <h2
              id="stale-modal-title"
              className="text-lg font-bold text-gray-900"
            >
              This abstract was edited by someone else
            </h2>
            <p className="mt-2 text-sm text-gray-700">
              Another person saved changes to this abstract while you had it
              open. To avoid overwriting their edits, you need to reload and
              see the latest version.
            </p>
            <p className="mt-2 text-sm text-gray-700">
              <strong>Your unsaved edits have been saved locally.</strong>{' '}
              After the page reloads, you&apos;ll see a yellow banner at the
              top with a <em>Restore my changes</em> button so you can merge
              them back in.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#1E4D2B] text-white text-sm font-semibold hover:bg-[#163d22]"
          >
            <RefreshCw size={16} />
            Reload now
          </button>
        </div>
      </div>
    </div>
  )
}

function AdminViewHeader({ status }: { status: SubmissionStatus }) {
  const label = statusLabel(status)
  const tone = statusTone(status)
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div>
        <h1 className="text-2xl font-bold text-[#1E4D2B]">
          Abstract (admin editing)
        </h1>
        <p className="text-sm text-gray-600 mt-0.5">
          You can edit any field regardless of status. Save Draft to persist
          without changing status; Finalize &amp; lock if you&apos;re resolving
          it for the submitter.
        </p>
      </div>
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium ${tone}`}
      >
        {status === 'finalized' ? <Lock size={14} /> : <CheckCircle2 size={14} />}
        {label}
      </div>
    </div>
  )
}

function StatusHeader({
  status,
  finalizeDeadline,
  submissionClosesAt,
  editingLocked,
}: {
  status: SubmissionStatus
  finalizeDeadline: string | null
  submissionClosesAt: string | null
  editingLocked: boolean
}) {
  const label = statusLabel(status)
  const tone = statusTone(status)

  // Event deadlines are stored as full timestamps (11:59pm MST). Vercel's
  // Node runtime defaults to UTC, so without an explicit timeZone the
  // formatter shifts the date forward by a day. Always render event
  // deadlines in the event's own timezone.
  const deadlineText = finalizeDeadline
    ? new Date(finalizeDeadline).toLocaleDateString(undefined, {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'America/Denver',
      })
    : null

  // Suppress lock-related subtitle copy until we're past the submission
  // close. Pre-close, submitters are focused on drafting and
  // mentioning auto-lock creates unnecessary anxiety. Null means we don't
  // know the close date → treat as pre-close and hide.
  const pastSubmissionClose = submissionClosesAt
    ? Date.now() > new Date(submissionClosesAt).getTime()
    : false

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div>
        <h1 className="text-2xl font-bold text-[#1E4D2B]">Your Submission</h1>
        {pastSubmissionClose && deadlineText && (
          <p className="text-sm text-gray-600 mt-0.5">
            {status === 'finalized'
              ? `Finalized. This submission is locked.`
              : editingLocked
                ? `Editing closed on ${deadlineText}.`
                : `Edit until ${deadlineText}. After that, submissions lock automatically.`}
          </p>
        )}
      </div>
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium ${tone}`}
      >
        {status === 'finalized' ? <Lock size={14} /> : <CheckCircle2 size={14} />}
        {label}
      </div>
    </div>
  )
}

function statusLabel(s: SubmissionStatus): string {
  switch (s) {
    case 'draft':
      return 'Draft saved'
    case 'submitted':
      return 'Submitted'
    case 'finalized':
      return 'Finalized'
    case 'withdrawn':
      return 'Withdrawn'
  }
}

function statusTone(s: SubmissionStatus): string {
  switch (s) {
    case 'draft':
      return 'bg-gray-100 text-gray-700'
    case 'submitted':
      return 'bg-blue-100 text-blue-800'
    case 'finalized':
      return 'bg-[#1E4D2B] text-white'
    case 'withdrawn':
      return 'bg-red-100 text-red-800'
  }
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] focus:border-[#1E4D2B] disabled:bg-gray-50 disabled:text-gray-600'

/**
 * Read-only "Presentation details" block below Preferences. Shows the
 * committee's final oral/poster assignment (once released) plus the
 * admin-scheduled Session / Time / Presentation #. Two independent
 * release gates — assignmentsReleased controls the format pill;
 * scheduleReleased controls session/time/#. Half-filled rows stay as
 * "To be announced" even after schedule release so the admin can
 * publish progressively. Time is derived from the session string.
 */
function PresentationDetailsSection({
  assignmentsReleased,
  assignedPresentationType,
  scheduleReleased,
  assignedSession,
  presentationNumber,
}: {
  assignmentsReleased: boolean
  assignedPresentationType: 'Oral' | 'Poster' | null
  scheduleReleased: boolean
  assignedSession: string | null
  presentationNumber: string | null
}) {
  const released = assignmentsReleased && !!assignedPresentationType
  const placeholder = (
    <span className="text-sm italic text-gray-500">To be announced</span>
  )
  const pending = (
    <span className="text-sm italic text-gray-500">
      Pending committee review
    </span>
  )

  const sessionValue =
    scheduleReleased && assignedSession ? (
      <span className="text-sm text-gray-900">{assignedSession}</span>
    ) : (
      placeholder
    )
  const timeDerived = scheduleReleased ? timeForSession(assignedSession) : null
  const timeValue = timeDerived ? (
    <span className="text-sm text-gray-900">{timeDerived}</span>
  ) : (
    placeholder
  )
  const numberValue =
    scheduleReleased && presentationNumber ? (
      <span className="text-sm text-gray-900 font-medium">
        {presentationNumber}
      </span>
    ) : (
      placeholder
    )

  return (
    <Section
      title="Presentation details"
      hint="Set by the planning committee after review. Visible here to presenters and mentors as read-only."
    >
      {released && assignedPresentationType === 'Oral' && (
        <div className="rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          Congratulations on being selected for an oral presentation!
          Session, time, and your presentation number appear below once
          the schedule is finalized.
        </div>
      )}
      {released && assignedPresentationType === 'Poster' && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          You&apos;ve been assigned a poster presentation. Session, time,
          and your poster number appear below once the schedule is
          finalized.
        </div>
      )}
      <dl className="divide-y divide-gray-100 border border-gray-200 rounded-md bg-white">
        <PresentationDetailRow
          label="Assigned format"
          value={
            released ? (
              <FormatPill format={assignedPresentationType!} />
            ) : (
              pending
            )
          }
        />
        <PresentationDetailRow label="Session" value={sessionValue} />
        <PresentationDetailRow label="Time" value={timeValue} />
        <PresentationDetailRow label="Presentation #" value={numberValue} />
      </dl>
    </Section>
  )
}

function PresentationDetailRow({
  label,
  value,
}: {
  label: string
  value: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-3 px-3 py-2">
      <dt className="text-xs font-semibold text-gray-600 uppercase tracking-wide self-center">
        {label}
      </dt>
      <dd className="text-sm text-gray-900 self-center">{value}</dd>
    </div>
  )
}

/**
 * Earned-sticker summary below Presentation details. Fed by server-computed
 * effective badge list (per-abstract compute + attendance + admin overrides).
 * Green Ambassador is intentionally omitted here — it's a per-author cert
 * lookup and would need a separate pass; see /achievements for the full
 * personal view including certs.
 */
function EarnedStickersSection({ earned }: { earned: AchievementKey[] }) {
  const items = earned
    .map((k) => ACHIEVEMENTS[k])
    .filter((a): a is NonNullable<typeof a> => !!a)
  return (
    <Section
      title="Stickers earned"
      hint="Fun bonus — these are the Research Day 2027 achievement stickers your abstract has unlocked so far. Picked up from the registration table on event day."
    >
      {items.length === 0 ? (
        <p className="text-sm italic text-gray-500">
          No stickers unlocked yet. More fire as you fill out your abstract,
          affiliations, and funding.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.map((a) => (
            <span
              key={a.key}
              className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-sm text-green-900"
              title={a.blurb}
            >
              <span className="text-base leading-none">{a.emoji}</span>
              <span className="font-medium">{a.label}</span>
            </span>
          ))}
        </div>
      )}
    </Section>
  )
}

function FormatPill({ format }: { format: 'Oral' | 'Poster' }) {
  const tone =
    format === 'Oral'
      ? 'bg-[#1E4D2B] text-white'
      : 'bg-blue-100 text-blue-900'
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-sm font-semibold ${tone}`}
    >
      {format}
    </span>
  )
}

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string
  hint?: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  )
}

// Word + char count for the abstract body. Colored amber if outside the
// ~250–500 word target so submitters have a visual nudge — no hard cap,
// since the guideline is a suggestion, not a rule.
function AbstractCount({ html }: { html: string }) {
  const words = richTextWordCount(html)
  const chars = richTextCharCount(html)
  const inRange = words >= 250 && words <= 500
  const tone = words === 0
    ? 'text-gray-400'
    : inRange
      ? 'text-gray-500'
      : 'text-amber-700'
  return (
    <p className={`mt-1 text-xs tabular-nums ${tone}`}>
      {words.toLocaleString()} {words === 1 ? 'word' : 'words'} ·{' '}
      {chars.toLocaleString()} characters
      {words > 0 && !inRange && (
        <span className="ml-1 text-amber-700">
          (target ~250–500)
        </span>
      )}
    </p>
  )
}

function RadioButton({
  name,
  value,
  checked,
  disabled,
  onChange,
  label,
}: {
  name: string
  value: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
  label: string
}) {
  return (
    <label
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm cursor-pointer ${
        checked
          ? 'bg-[#1E4D2B] text-white border-[#1E4D2B]'
          : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50'
      } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="sr-only"
      />
      {label}
    </label>
  )
}
