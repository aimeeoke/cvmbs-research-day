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

  const [
    { data: profiles },
    { data: allRoles },
    { data: authorRows },
    { data: submitterRows },
    { data: facultyRows },
  ] = await Promise.all([
    service
      .from('profiles')
      .select('id, first_name, last_name, full_name, email')
      .order('last_name', { ascending: true, nullsFirst: false }),
    service.from('user_roles').select('user_id, role'),
    // Relational roles — mentor / presenter are derived from submission_authors
    // rows, not from user_roles. Admin wants to be able to impersonate "that
    // mentor who reported the blank-form bug" and find them by searching.
    service
      .from('submission_authors')
      .select('profile_id, faculty_id, email, is_presenter, is_mentor'),
    service.from('submissions').select('submitter_id'),
    service.from('faculty').select('id, profile_id, email'),
  ])

  // Build fast lookups from the user_roles table (stored roles).
  const rolesByUser = new Map<string, string[]>()
  for (const row of (allRoles ?? []) as { user_id: string; role: string }[]) {
    const bucket = rolesByUser.get(row.user_id) ?? []
    bucket.push(row.role)
    rolesByUser.set(row.user_id, bucket)
  }

  // Faculty → profile_id/email lookup so faculty-picker mentor rows surface
  // on the linked profile's tags.
  const facultyToProfileId = new Map<string, string>()
  const facultyToEmail = new Map<string, string>()
  for (const f of (facultyRows ?? []) as {
    id: string
    profile_id: string | null
    email: string | null
  }[]) {
    if (f.profile_id) facultyToProfileId.set(f.id, f.profile_id)
    if (f.email) facultyToEmail.set(f.id, f.email.toLowerCase())
  }

  // Walk submission_authors and collect which profile_ids and emails are
  // presenters/mentors somewhere. Mentors via faculty_id resolve through the
  // faculty lookup — a CVMBS faculty mentor who's signed in gets the mentor
  // tag even though their submission_authors row has only faculty_id, not
  // profile_id.
  const presenterProfileIds = new Set<string>()
  const presenterEmails = new Set<string>()
  const mentorProfileIds = new Set<string>()
  const mentorEmails = new Set<string>()

  for (const row of (authorRows ?? []) as {
    profile_id: string | null
    faculty_id: string | null
    email: string | null
    is_presenter: boolean
    is_mentor: boolean
  }[]) {
    if (row.is_presenter) {
      if (row.profile_id) presenterProfileIds.add(row.profile_id)
      if (row.email) presenterEmails.add(row.email.toLowerCase())
    }
    if (row.is_mentor) {
      if (row.profile_id) mentorProfileIds.add(row.profile_id)
      if (row.email) mentorEmails.add(row.email.toLowerCase())
      if (row.faculty_id) {
        const pid = facultyToProfileId.get(row.faculty_id)
        if (pid) mentorProfileIds.add(pid)
        const em = facultyToEmail.get(row.faculty_id)
        if (em) mentorEmails.add(em)
      }
    }
  }

  const submitterIds = new Set<string>()
  for (const row of (submitterRows ?? []) as { submitter_id: string | null }[]) {
    if (row.submitter_id) submitterIds.add(row.submitter_id)
  }

  const users = (profiles ?? []).map((p) => {
    const row = p as {
      id: string
      first_name: string | null
      last_name: string | null
      full_name: string | null
      email: string | null
    }
    const storedRoles = rolesByUser.get(row.id) ?? []
    const emailLc = (row.email ?? '').toLowerCase()
    const relational: string[] = []
    if (
      presenterProfileIds.has(row.id) ||
      (emailLc && presenterEmails.has(emailLc))
    ) {
      relational.push('presenter')
    }
    if (
      mentorProfileIds.has(row.id) ||
      (emailLc && mentorEmails.has(emailLc))
    ) {
      relational.push('mentor')
    }
    if (submitterIds.has(row.id)) {
      relational.push('submitter')
    }
    // Keep stored roles first (admin / committee_member / judge / volunteer),
    // then relational tags. De-dupe in case the user actively requested the
    // mentor role AND is on an abstract as a mentor.
    const merged = Array.from(new Set([...storedRoles, ...relational]))
    return {
      id: row.id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      fullName:
        row.full_name ||
        [row.first_name, row.last_name].filter(Boolean).join(' ') ||
        null,
      roles: merged,
    }
  })

  return NextResponse.json({ users, realUserId: user.id })
}
