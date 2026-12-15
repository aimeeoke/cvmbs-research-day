'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

/**
 * Scheduling is admin-only. Committee members review orals but the final
 * schedule (rooms, times, poster numbers) is the admin's call.
 */
async function requireFullAdmin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/admin/scheduling')

  const { data: roleRows } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
  const isAdmin = (roleRows ?? []).some((r) => r.role === 'admin')
  if (!isAdmin) throw new Error('Not authorized.')

  return { supabase }
}

export async function updatePresentationAssignment(
  submissionId: string,
  patch: { assigned_session?: string | null; presentation_number?: string | null }
) {
  const { supabase } = await requireFullAdmin()

  // Trim strings and normalize empty → null so the UI can send either.
  const clean: Record<string, string | null> = {}
  if ('assigned_session' in patch) {
    const v = patch.assigned_session?.trim() ?? ''
    clean.assigned_session = v === '' ? null : v
  }
  if ('presentation_number' in patch) {
    const v = patch.presentation_number?.trim() ?? ''
    clean.presentation_number = v === '' ? null : v
  }

  if (Object.keys(clean).length === 0) return { ok: true as const }

  const { error } = await supabase
    .from('submissions')
    .update(clean)
    .eq('id', submissionId)
  if (error) throw new Error(error.message)

  // Both surfaces that read these live.
  revalidatePath('/admin/scheduling')
  revalidatePath('/submit')
  revalidatePath('/admin/abstracts')
  return { ok: true as const }
}

export async function setScheduleReleased(release: boolean) {
  const { supabase } = await requireFullAdmin()

  const { data: eventRow, error: eventErr } = await supabase
    .from('events')
    .select('id')
    .eq('is_active', true)
    .maybeSingle()
  if (eventErr) throw new Error(eventErr.message)
  if (!eventRow) throw new Error('No active event.')

  const { error } = await supabase
    .from('events')
    .update({
      schedule_released_at: release ? new Date().toISOString() : null,
    })
    .eq('id', eventRow.id)
  if (error) throw new Error(error.message)

  revalidatePath('/admin/scheduling')
  revalidatePath('/submit')
  return { ok: true as const }
}
