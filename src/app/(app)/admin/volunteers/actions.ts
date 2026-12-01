'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

async function requireAdminAccess() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/admin/volunteers')

  const { data: roleRows } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
  const hasAccess = (roleRows ?? []).some(
    (r) => r.role === 'admin' || r.role === 'committee_member'
  )
  if (!hasAccess) throw new Error('Not authorized.')

  return { supabase, userId: user.id }
}

type JudgeStatus = 'pending' | 'approved' | 'backup' | 'declined'

export async function setJudgeStatus(registrationId: string, status: JudgeStatus) {
  const { supabase, userId } = await requireAdminAccess()
  const { error } = await supabase
    .from('judge_registrations')
    .update({
      status,
      status_set_by: userId,
      status_set_at: new Date().toISOString(),
    })
    .eq('id', registrationId)
  if (error) throw new Error(error.message)

  revalidatePath('/admin/volunteers')
  revalidatePath('/judge')
  return { ok: true as const }
}

export async function adminRemoveVolunteer(signupId: string) {
  const { supabase } = await requireAdminAccess()
  const { error } = await supabase
    .from('volunteer_signups')
    .delete()
    .eq('id', signupId)
  if (error) throw new Error(error.message)

  revalidatePath('/admin/volunteers')
  revalidatePath('/volunteer/event')
  return { ok: true as const }
}
