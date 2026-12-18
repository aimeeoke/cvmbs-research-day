import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { readImpersonationCookie } from '@/lib/impersonation'
import type { Profile, UserRole } from '@/lib/types/database'

export type CurrentUser = {
  id: string
  email: string
  profile: Profile | null
  roles: UserRole[]
  /** True admin — can do everything, including role requests + withdrawals. */
  isAdmin: boolean
  /** Committee member — admin-like access to abstracts / names / certs, but
   *  NOT role requests + withdrawals. Distinct from isAdmin. */
  isCommittee: boolean
  /** isAdmin OR isCommittee. Use this for gating pages/actions where either
   *  role is acceptable (the majority of the admin console). */
  hasAdminAccess: boolean
  /** The real signed-in admin, when impersonation is active. Null otherwise.
   *  Used by the ImpersonationBanner to show "Return to [name]". */
  impersonator: {
    id: string
    email: string
    displayName: string | null
  } | null
}

/**
 * Reads the current user, profile, and role list from server components.
 * Returns null when nobody is signed in.
 *
 * Impersonation: if the real signed-in user is an admin AND the
 * cvmbs_impersonate_uid cookie is set, this returns the impersonated user's
 * profile + roles instead of the admin's. UI gates (isAdmin, isCommittee,
 * showAdminLink, "my role" badges, editable/locked form fields) all respect
 * the swap automatically. Writes still execute under the real admin's RLS
 * identity — the banner warns about this.
 *
 * A non-admin cannot impersonate: if the real user isn't an admin, the cookie
 * is ignored and we return the real user. This is re-verified on every call,
 * so forging the cookie client-side has no effect.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient()

  const {
    data: { user: realUser },
  } = await supabase.auth.getUser()

  if (!realUser) return null

  const [{ data: realProfile }, { data: realRoleRows }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', realUser.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', realUser.id),
  ])

  const realRoles: UserRole[] = (realRoleRows ?? []).map((r) => r.role as UserRole)
  const realIsAdmin = realRoles.includes('admin')

  const impersonatedId = await readImpersonationCookie()

  if (!impersonatedId || !realIsAdmin || impersonatedId === realUser.id) {
    const isCommittee = realRoles.includes('committee_member')
    return {
      id: realUser.id,
      email: realUser.email ?? '',
      profile: (realProfile as Profile | null) ?? null,
      roles: realRoles,
      isAdmin: realIsAdmin,
      isCommittee,
      hasAdminAccess: realIsAdmin || isCommittee,
      impersonator: null,
    }
  }

  // Load the impersonated user's profile + roles via service-role client
  // (bypasses RLS — we've already verified the caller is a real admin).
  const service = createServiceRoleClient()
  const [{ data: targetProfile }, { data: targetRoleRows }, { data: targetAuth }] =
    await Promise.all([
      service.from('profiles').select('*').eq('id', impersonatedId).maybeSingle(),
      service.from('user_roles').select('role').eq('user_id', impersonatedId),
      service.auth.admin.getUserById(impersonatedId),
    ])

  if (!targetProfile) {
    // Target vanished — fall back to the real admin and the client will clear
    // the cookie on next interaction.
    const isCommittee = realRoles.includes('committee_member')
    return {
      id: realUser.id,
      email: realUser.email ?? '',
      profile: (realProfile as Profile | null) ?? null,
      roles: realRoles,
      isAdmin: realIsAdmin,
      isCommittee,
      hasAdminAccess: realIsAdmin || isCommittee,
      impersonator: null,
    }
  }

  const targetRoles: UserRole[] = (targetRoleRows ?? []).map(
    (r) => r.role as UserRole
  )
  const isAdmin = targetRoles.includes('admin')
  const isCommittee = targetRoles.includes('committee_member')

  const realProfileTyped = (realProfile as Profile | null) ?? null

  return {
    id: impersonatedId,
    email: targetAuth?.user?.email ?? (targetProfile as Profile).email ?? '',
    profile: targetProfile as Profile,
    roles: targetRoles,
    isAdmin,
    isCommittee,
    hasAdminAccess: isAdmin || isCommittee,
    impersonator: {
      id: realUser.id,
      email: realUser.email ?? '',
      displayName:
        realProfileTyped?.full_name ||
        [realProfileTyped?.first_name, realProfileTyped?.last_name]
          .filter(Boolean)
          .join(' ') ||
        null,
    },
  }
}
