/**
 * Shared between /admin/scheduling (where admin picks the session),
 * /submit Presentation details (where presenters see it), and the
 * committee-review CSV export.
 *
 * Time is DERIVED from the session string -- every talk in Session I
 * shares the same 11:00 am - 1:00 pm window regardless of room, so we
 * don't store time as a separate column. The admin UI derives and
 * displays it so Aimee can sanity-check at a glance.
 */

export const POSTER_SESSIONS = [
  'Undergraduate',
  'Session I',
  'Session II',
] as const

export const ORAL_SESSIONS = [
  'Session I - Boardroom',
  'Session I - Auditorium',
  'Session II - Boardroom',
  'Session II - Auditorium',
] as const

export type PosterSession = (typeof POSTER_SESSIONS)[number]
export type OralSession = (typeof ORAL_SESSIONS)[number]

export function sessionOptionsForFormat(
  format: 'Oral' | 'Poster' | null
): readonly string[] {
  if (format === 'Oral') return ORAL_SESSIONS
  if (format === 'Poster') return POSTER_SESSIONS
  return []
}

/**
 * Returns the public-facing time window for an assigned_session value.
 * Null when the session isn't recognized (free-text override) so callers
 * can degrade gracefully -- show the raw string without a derived time.
 */
export function timeForSession(session: string | null): string | null {
  if (!session) return null
  if (session === 'Undergraduate') return '10:00 – 10:45 am'
  // Match Session II before Session I so "Session II - Auditorium" doesn't
  // get mis-classified by a prefix check on "Session I".
  if (session === 'Session II' || session.startsWith('Session II -')) {
    return '1:15 – 3:15 pm'
  }
  if (session === 'Session I' || session.startsWith('Session I -')) {
    return '11:00 am – 1:00 pm'
  }
  return null
}
