import { cookies } from 'next/headers'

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
