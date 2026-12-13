import { TrackLink } from "@/components/track-link"
import { FREE_TIER_LABEL } from "@/lib/subscription"
import { WALKTHROUGH_LABEL, bookingHref } from "@/lib/walkthrough"

/** Step 3 of the journey: free account, walkthrough, or Enterprise. */
export function NextStepChoice({ location, signedIn }: { location: string; signedIn: boolean }) {
  return (
    <section className="r2-sec">
      <div className="r2-sec-h">Where next?</div>
      <div className="r2-choice">
        {signedIn ? (
          <div>
            <h4>More sample briefings</h4>
            <p>Your {FREE_TIER_LABEL} account opens every briefing our editors have approved as a sample.</p>
            <TrackLink href="/start" event="sample_briefing_clicked" location={location} className="r2-btn p">Start here</TrackLink>
          </div>
        ) : (
          <div>
            <h4>Create a free {FREE_TIER_LABEL} account</h4>
            <p>Read more complete sample briefings and get guided through the Radar. No card needed.</p>
            <TrackLink href="/auth/signup?next=/start" event="signup_cta_clicked" location={location} className="r2-btn p">Create free account</TrackLink>
          </div>
        )}
        <div>
          <h4>{WALKTHROUGH_LABEL}</h4>
          <p>See how the editors use it, ask about our research, and tell us how you find companies today.</p>
          <TrackLink href={bookingHref(location)} event="walkthrough_clicked" location={location} className="r2-btn o">Book a walkthrough</TrackLink>
        </div>
        <div>
          <h4>Enterprise</h4>
          <p>Team access, broader coverage and how the Radar can fit your investment workflow.</p>
          <TrackLink href={`/walkthrough?topic=enterprise&from=${encodeURIComponent(location)}`} event="enterprise_contact_clicked" location={location} className="r2-btn o">Talk to us</TrackLink>
        </div>
      </div>
    </section>
  )
}
