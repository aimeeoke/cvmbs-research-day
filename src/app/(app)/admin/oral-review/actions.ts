'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

async function requireAdminAccess() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/admin/oral-review')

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

export async function toggleOralSelection(
  submissionId: string,
  select: boolean
) {
  const { supabase, userId } = await requireAdminAccess()

  if (select) {
    const { error } = await supabase
      .from('oral_review_selections')
      .upsert(
        {
          submission_id: submissionId,
          selected_by: userId,
          selected_at: new Date().toISOString(),
        },
        { onConflict: 'submission_id' }
      )
    if (error) throw new Error(error.message)
  } else {
    const { error } = await supabase
      .from('oral_review_selections')
      .delete()
      .eq('submission_id', submissionId)
    if (error) throw new Error(error.message)
  }

  revalidatePath('/admin/oral-review')
  return { ok: true as const }
}
