import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'

export const IMPERSONATION_COOKIE = 'cvmbs_impersonate_uid'

/**
 * Read the impersonation cookie (server-side). Returns the target user_id
 * if an admin has activated impersonation, otherwise null.
 *
 * The cookie is set by POST /api/dev-tools/impersonate and only trusted when
 * the caller is a real admin (verified server-side at every read via
 * getCurrentUser's guard). A non-admin forging this cookie would get no effect
 * because getCurrentUser refuses to swap identity unless the real user is admin.
 */
export async function readImpersonationCookie(): Promise<string | null> {
  const store = await cookies()
  const val = store.get(IMPERSONATION_COOKIE)?.value?.trim()
  return val ? val : null
}

/**
 * Look up an impersonated user's linked faculty_id, if any. Returns null when
 * the user isn't on the faculty roster — most users aren't. Only needed when
 * filtering abstracts by "would this user see it" — faculty-picker mentor rows
 * grant access via faculty.profile_id -> submission_authors.faculty_id.
 */
export async function getFacultyIdForUser(
  userId: string
): Promise<string | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('faculty')
    .select('id')
    .eq('profile_id', userId)
    .maybeSingle()
  return (data as { id: string } | null)?.id ?? null
}

type AuthorAccessRow = {
  profile_id: string | null
  email: string | null
  faculty_id: string | null
}

/**
 * Does the given user have at least one of the 5 access paths to this
 * submission? Mirrors the RLS helper `current_user_can_access_submission()`
 * for the four non-admin paths. Used in server components to simulate the
 * impersonated user's row-level visibility against submission data that was
 * fetched via the real admin's identity (which sees everything).
 *
 * Skip the admin path: an admin impersonating someone wants to see what
 * THAT user sees, not inherit admin's own all-access.
 */
export function effectiveUserHasAccess(args: {
  submitterId: string
  authors: AuthorAccessRow[]
  userId: string
  userEmail: string
  userFacultyId: string | null
}): boolean {
  if (args.submitterId === args.userId) return true
  const emailLc = args.userEmail.toLowerCase()
  return args.authors.some(
    (a) =>
      a.profile_id === args.userId ||
      (!!a.email && a.email.toLowerCase() === emailLc) ||
      (args.userFacultyId !== null && a.faculty_id === args.userFacultyId)
  )
}
