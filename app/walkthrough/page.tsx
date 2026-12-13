import type { Metadata } from "next"
import Link from "next/link"
import { AppNav } from "@/components/app-nav"
import { SiteFooter } from "@/components/site-footer"
import { WalkthroughForm } from "@/components/walkthrough/walkthrough-form"
import { BookingCalendar } from "@/components/walkthrough/booking-calendar"
import { createClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/email"
import { WALKTHROUGH_LABEL, bookableHosts } from "@/lib/walkthrough"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Book a 10-minute Radar walkthrough · France AI Radar",
  description:
    "Meet the France AI Radar team for a short demonstration, ask questions about our research, and discuss how Radar could fit into your investment workflow. No plan needed.",
}

export default async function WalkthroughPage({ searchParams }: { searchParams: Promise<{ from?: string; topic?: string }> }) {
  const { from, topic } = await searchParams
  const enterprise = topic === "enterprise"
  const label = from && /^[a-z0-9_:-]{1,40}$/i.test(from) ? from : null
  const source = enterprise ? `enterprise${label ? `:${label}` : ""}` : label
  const hosts = bookableHosts(SITE_URL)
  // Enterprise enquiries always go through the form; walkthroughs only when no calendar is set.
  const requestMode = enterprise || hosts.length === 0

  // Prefill for signed-in visitors.
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  let name = ""
  if (user) {
    const { data } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle()
    name = data?.full_name ?? ""
  }

  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <div className="r2-hero">
        <div className="page-container r2-hero-in">
          <div className="r2-eyebrow"><span className="bk" />{enterprise ? "Enterprise" : "No plan needed"}</div>
          <h1 className="r2-h1">{enterprise ? "Talk to us about Enterprise" : WALKTHROUGH_LABEL}</h1>
          <p className="r2-lede">
            {enterprise
              ? "Team access, broader coverage and how the Radar can fit your investment workflow. Tell us about your team and we'll reply by email."
              : "Meet the France AI Radar team for a short demonstration, ask questions about our research, and discuss how Radar could fit into your investment workflow."}
          </p>
        </div>
      </div>

      <div className="page-container r2-page" style={{ maxWidth: 900 }}>
        {!enterprise && (
          <section className="r2-sec">
            <div className="r2-sec-h">What we cover in ten minutes</div>
            <ol className="r2-steps">
              <li><div className="n">2 min</div><h4>Your sourcing</h4><p>Where early French AI companies reach you today, and what you miss.</p></li>
              <li><div className="n">4 min</div><h4>One briefing, live</h4><p>Signals, strength, founders, and what remains unverified, on a real file.</p></li>
              <li><div className="n">2 min</div><h4>Alerts &amp; lists</h4><p>Tracking companies until they are worth a first call.</p></li>
              <li><div className="n">2 min</div><h4>Your questions</h4><p>Plans, coverage, and what you would want us to add.</p></li>
            </ol>
          </section>
        )}

        {!requestMode && (
          <section className="r2-sec">
            <div className="r2-sec-h">1 · Pick a slot</div>
            <BookingCalendar hosts={hosts} location={label ?? "walkthrough"} />
          </section>
        )}

        <section className="r2-sec">
          <div className="r2-sec-h">
            {enterprise ? "Your enquiry" : requestMode ? "Request a walkthrough" : "2 · Help us prepare (optional, two minutes)"}
          </div>
          <p className="r2-note" style={{ marginTop: -8, marginBottom: 20 }}>
            {enterprise
              ? "Only name and email are required. The rest helps us prepare."
              : requestMode
                ? "Tell us when suits you and we'll email you a few times. The other questions are optional."
                : "Answers go to the person you're meeting. Every question except name and email is optional."}
          </p>
          <WalkthroughForm requestMode={requestMode} enterprise={enterprise} source={source} defaultName={name} defaultEmail={user?.email ?? ""} />
        </section>

        <p className="r2-note">
          Prefer to look first? <Link href="/sample-brief" className="r2-inline">Read a complete sample briefing</Link>, no account needed.
        </p>
      </div>
      <SiteFooter />
    </div>
  )
}
