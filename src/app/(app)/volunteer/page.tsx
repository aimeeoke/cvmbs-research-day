import Link from 'next/link'
import { Gavel, HandHeart } from 'lucide-react'

export const metadata = { title: 'Volunteer · CVMBS Research Day' }

export default function VolunteerLanding() {
  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-[#1E4D2B] flex items-center gap-2">
          <HandHeart size={28} />
          Volunteer
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Research Day runs on volunteer power — thanks for pitching in. Pick
          one or both:
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Link
          href="/judge"
          className="block bg-white rounded-xl border border-gray-200 shadow-sm p-5 hover:border-[#1E4D2B]/40 hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-2 text-[#1E4D2B]">
            <Gavel size={22} />
            <h2 className="text-lg font-semibold">Judge presentations</h2>
          </div>
          <p className="text-sm text-gray-600 mt-2">
            Score student research during the event. Faculty, postdocs,
            advanced trainees, and grad students eligible — eligibility rules
            on the form. Takes about 2 hours during one of the sessions.
          </p>
        </Link>

        <Link
          href="/volunteer/event"
          className="block bg-white rounded-xl border border-gray-200 shadow-sm p-5 hover:border-[#1E4D2B]/40 hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-2 text-[#1E4D2B]">
            <HandHeart size={22} />
            <h2 className="text-lg font-semibold">Event helper</h2>
          </div>
          <p className="text-sm text-gray-600 mt-2">
            Sign up for a specific station — poster setup the day before,
            check-in table, sticker distribution, room moderator, cleanup
            crew, etc. Backup slots available so you can offer coverage
            without over-committing.
          </p>
        </Link>
      </div>
    </div>
  )
}
