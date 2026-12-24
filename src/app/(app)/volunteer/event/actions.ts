'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'

/**
 * Sign the current user up for a volunteer role. Enforces
 * (min_count + backup_count) cap in the same transaction we insert, so
 * a race between two browsers can't push a role over capacity.
 *
 * Phone number is accepted but optional (Dec 3, 2026 — committee decided
 * to drop the phone requirement during sign-up).
 */
export async function signUpForRole(roleId: string, displayName: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/volunteer/event')

  const cleanName = displayName.trim()
  if (!cleanName) {
    return { ok: false as const, error: 'Name is required.' }
  }

  // Load role + current sign-up count. The count must go through the
  // admin client — volunteer_signups RLS is self-only, so the user
  // session can only see their own rows and would never detect that
  // a role is full.
  const adminClient = createServiceRoleClient()
  const [{ data: role }, { count: current }] = await Promise.all([
    supabase
      .from('volunteer_roles')
      .select('id, min_count, backup_count')
      .eq('id', roleId)
      .maybeSingle(),
    adminClient
      .from('volunteer_signups')
      .select('id', { count: 'exact', head: true })
      .eq('role_id', roleId),
  ])

  if (!role) {
    return { ok: false as const, error: 'That role no longer exists.' }
  }
  const cap = role.min_count + role.backup_count
  if ((current ?? 0) >= cap) {
    return {
      ok: false as const,
      error: 'This role is already full (including backups).',
    }
  }

  const { error } = await supabase
    .from('volunteer_signups')
    .insert({
      role_id: roleId,
      user_id: user.id,
      display_name: cleanName,
      phone: null,
    })

  if (error) {
    // Unique violation = already signed up for this role
    if (error.code === '23505') {
      return {
        ok: false as const,
        error: 'You are already signed up for this role.',
      }
    }
    return { ok: false as const, error: error.message }
  }

  revalidatePath('/volunteer/event')
  revalidatePath('/admin/volunteers')
  return { ok: true as const }
}

/** Cancel the current user's sign-up for a role. */
export async function cancelSignUp(roleId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/volunteer/event')

  const { error } = await supabase
    .from('volunteer_signups')
    .delete()
    .eq('role_id', roleId)
    .eq('user_id', user.id)

  if (error) return { ok: false as const, error: error.message }

  revalidatePath('/volunteer/event')
  revalidatePath('/admin/volunteers')
  return { ok: true as const }
}
