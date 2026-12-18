import { SiteSidebar } from '@/components/site-sidebar'
import { getCurrentUser } from '@/lib/auth'
import { isPresenterOnActiveEvent } from '@/lib/leaderboard/presenter-gate'
import { ImpersonationBanner } from '@/components/impersonation-banner'
import { RoleSwitcher } from '@/components/role-switcher'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getCurrentUser()
  const isPresenter = user
    ? await isPresenterOnActiveEvent(user.id, user.email)
    : false

  const impersonating = user?.impersonator
  // The RoleSwitcher only renders when the REAL signed-in user is admin.
  // During impersonation the effective roles may be anything (even "no roles"),
  // so we drive visibility off impersonator presence + real-admin assumption.
  // If not impersonating, we show for actual admins. If impersonating, the
  // real user is already verified admin (getCurrentUser enforces that).
  const showSwitcher = !!user && (user.isAdmin || !!impersonating)

  const impersonatedDisplay =
    user?.profile?.full_name ||
    [user?.profile?.first_name, user?.profile?.last_name]
      .filter(Boolean)
      .join(' ') ||
    user?.email ||
    'target user'

  return (
    <div className="min-h-screen flex flex-col">
      {impersonating && user && (
        <ImpersonationBanner
          impersonatedName={impersonatedDisplay}
          impersonatedEmail={user.email}
          impersonatedRoles={user.roles}
          returnToName={
            impersonating.displayName ?? impersonating.email ?? 'admin'
          }
        />
      )}
      <div className="flex flex-col lg:flex-row flex-1">
        <SiteSidebar
          signedIn={!!user}
          showAdminLink={user?.hasAdminAccess ?? false}
          showPresenterLinks={isPresenter}
          displayName={user?.profile?.full_name ?? null}
          displayEmail={user?.email}
        />
        <main className="flex-1 min-w-0 relative">
          {showSwitcher && (
            <div className="sticky top-0 z-30 flex justify-end px-3 py-2 bg-white/80 backdrop-blur border-b border-gray-100">
              <RoleSwitcher currentlyImpersonating={!!impersonating} />
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}
