import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'

/**
 * Scheduling is admin-only. Committee members can reach /admin but the
 * schedule — rooms, times, poster numbers — is the admin's call to
 * finalize. Belt + suspenders: the actions in ./actions.ts refuse too.
 */
export default async function AdminSchedulingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login?redirect=/admin/scheduling')
  if (!user.isAdmin) redirect('/admin')
  return <>{children}</>
}
