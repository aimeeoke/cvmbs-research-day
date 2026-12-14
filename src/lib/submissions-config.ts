/**
 * Cycle-level flags for abstract submission. Flip these at the start of
 * each Research Day cycle; they're deliberately not DB-backed so the
 * change is a git-visible commit (and auto-deploys with the rest of the
 * cycle prep).
 */

/**
 * Whether anyone can start a NEW abstract submission from the portal.
 * Set to false after the submission deadline passes so the "New
 * submission" button stays visible-but-disabled (expectations stay
 * clear) and the server-side action refuses to create drafts.
 *
 * Does NOT affect editing existing drafts / submitted abstracts — those
 * stay editable until the finalize deadline on the active event.
 *
 * Flip to true at the start of each cycle (October-ish).
 */
export const NEW_SUBMISSIONS_ENABLED = false
