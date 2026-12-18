import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { IMPERSONATION_COOKIE } from '@/lib/impersonation'

/**
 * POST /api/dev-tools/impersonate
 *   body: { user_id: string }
 *
 * Sets the impersonation cookie so getCurrentUser() returns the target user's
 * identity. Admin-only — re-verified server-side on every call via the real
 * caller's user_roles row. A non-admin forging the cookie gets no effect.
 *
 * DELETE /api/dev-tools/impersonate
 *   Clears the cookie.
 */
async function verifyAdminCaller(): Promise<
  | { ok: true; realUserId: string }
  | { ok: false; status: number; message: string }
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, status: 401, message: 'Not signed in.' }

  const service = createServiceRoleClient()
  const { data: roles } = await service
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)

  const isAdmin = (roles ?? []).some(
    (r) => (r as { role: string }).role === 'admin'
  )
  if (!isAdmin) return { ok: false, status: 403, message: 'Admins only.' }

  return { ok: true, realUserId: user.id }
}

export async function POST(request: Request) {
  const auth = await verifyAdminCaller()
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status })
  }

  let body: { user_id?: string }
  try {
    body = (await request.json()) as { user_id?: string }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const targetId = body.user_id?.trim()
  if (!targetId) {
    return NextResponse.json({ error: 'user_id is required.' }, { status: 400 })
  }

  // Confirm target exists.
  const service = createServiceRoleClient()
  const { data: target } = await service
    .from('profiles')
    .select('id')
    .eq('id', targetId)
    .maybeSingle()
  if (!target) {
    return NextResponse.json({ error: 'Target user not found.' }, { status: 404 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set(IMPERSONATION_COOKIE, targetId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 8, // 8 hours
  })
  return response
}

export async function DELETE() {
  // Clearing doesn't require admin — anyone can end their own impersonation
  // session even if their role changes mid-session. The cookie has no effect
  // for non-admins anyway, but clearing is idempotent.
  const response = NextResponse.json({ ok: true })
  response.cookies.set(IMPERSONATION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
  return response
}
