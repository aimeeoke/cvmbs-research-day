import Link from 'next/link'
import { TrendingUp } from 'lucide-react'
import { getLeaderboardConfig } from '@/lib/leaderboard/config'
import { getNeedsReviewAbstracts } from '@/lib/leaderboard/needs-review-abstracts'
import LeaderboardConfigForm from './config-form'

export const metadata = { title: 'Leaderboard config · Admin' }

export default async function AdminLeaderboardPage() {
  const [config, needsReview] = await Promise.all([
    getLeaderboardConfig(),
    getNeedsReviewAbstracts(),
  ])

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-[#1E4D2B] hover:underline">
          ← Admin
        </Link>
        <h1 className="text-3xl font-bold text-[#1E4D2B] flex items-center gap-2 mt-1">
          <TrendingUp size={28} />
          Leaderboard config
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Phase milestones, thermometer values, Green Pipette scoring,
          and feature flags for the <Link href="/leaderboard" className="underline">/leaderboard</Link> page.
        </p>
      </div>

      <LeaderboardConfigForm
        initial={{
          thermometer_goal: config.thermometer_goal,
          thermometer_marker_2025: config.thermometer_marker_2025,
          thermometer_marker_2026: config.thermometer_marker_2026,
          race_starts_at: config.race_starts_at,
          event_starts_at: config.event_starts_at,
          awards_dark_at: config.awards_dark_at,
          champions_published_at: config.champions_published_at,
          ambassador_cap: config.ambassador_cap,
          show_thermometer: config.show_thermometer,
          show_guild_showdown: config.show_guild_showdown,
          show_green_pipette: config.show_green_pipette,
          show_platinum_mentoring: config.show_platinum_mentoring,
          show_dept_turnout: config.show_dept_turnout,
          guild_cohort_undergrad: config.guild_cohort_undergrad,
          guild_cohort_grad: config.guild_cohort_grad,
          guild_cohort_dvm: config.guild_cohort_dvm,
          guild_cohort_postdoc_resident_intern: config.guild_cohort_postdoc_resident_intern,
          guild_cohort_staff: config.guild_cohort_staff,
        }}
      />

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-gray-900">
          Abstracts needing review ({needsReview.length})
        </h2>
        <p className="text-sm text-gray-600">
          These abstracts don&apos;t contribute to any department&apos;s leaderboard total
          because Faculty Mentor 1 isn&apos;t a CVMBS faculty with a known department.
          Fix by opening the abstract and re-picking Mentor 1 from the CVMBS roster,
          or by updating the faculty row directly in Supabase.
        </p>
        {needsReview.length === 0 ? (
          <p className="text-sm text-gray-500 italic">Nothing to review — every abstract is credited.</p>
        ) : (
          <ul className="divide-y divide-gray-200 border border-gray-200 rounded-md bg-white">
            {needsReview.map(a => (
              <li key={a.submissionId} className="p-3 text-sm flex flex-col sm:flex-row sm:items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-gray-900">
                    {a.presenterName ?? <em className="text-gray-400">(no presenter)</em>}
                  </div>
                  <div className="text-xs text-gray-600 truncate">{a.titlePlain}</div>
                  <div className="text-xs text-amber-800 mt-0.5">{a.reasonLabel}</div>
                </div>
                <Link
                  href={`/admin/abstracts/${a.submissionId}`}
                  className="text-xs font-medium text-[#1E4D2B] hover:underline flex-shrink-0"
                >
                  Open abstract →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
