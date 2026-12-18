import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'

/**
 * GET /api/dev-tools/users
 *
 * Returns every user with their roles for the admin's impersonation picker.
 * Admin-only. Uses service-role to see every profile + role regardless of RLS.
 */
export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })
  }

  const service = createServiceRoleClient()
  const { data: roles } = await service
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
  const isAdmin = (roles ?? []).some(
    (r) => (r as { role: string }).role === 'admin'
  )
  if (!isAdmin) {
    return NextResponse.json({ error: 'Admins only.' }, { status: 403 })
  }

  const [{ data: profiles }, { data: allRoles }] = await Promise.all([
    service
      .from('profiles')
      .select('id, first_name, last_name, full_name, email')
      .order('last_name', { ascending: true, nullsFirst: false }),
    service.from('user_roles').select('user_id, role'),
  ])

  const rolesByUser = new Map<string, string[]>()
  for (const row of (allRoles ?? []) as { user_id: string; role: string }[]) {
    const bucket = rolesByUser.get(row.user_id) ?? []
    bucket.push(row.role)
    rolesByUser.set(row.user_id, bucket)
  }

  const users = (profiles ?? []).map((p) => {
    const row = p as {
      id: string
      first_name: string | null
      last_name: string | null
      full_name: string | null
      email: string | null
    }
    return {
      id: row.id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      fullName:
        row.full_name ||
        [row.first_name, row.last_name].filter(Boolean).join(' ') ||
        null,
      roles: rolesByUser.get(row.id) ?? [],
    }
  })

  return NextResponse.json({ users, realUserId: user.id })
}
