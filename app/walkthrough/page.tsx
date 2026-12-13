import type { Metadata } from "next"
import Link from "next/link"
import { AppNav } from "@/components/app-nav"
import { SiteFooter } from "@/components/site-footer"
import { WalkthroughForm } from "@/components/walkthrough/walkthrough-form"
import { createClient } from "@/lib/supabase/server"
import { WALKTHROUGH_LABEL, walkthroughHosts } from "@/lib/walkthrough"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Book a 10-minute Radar walkthrough · France AI Radar",
  description: "Ten minutes with the editors: how to read a Radar brief, and how it can fit the way you find companies. No plan needed.",
}

export default async function WalkthroughPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams
  const source = from && /^[a-z0-9_-]{1,40}$/i.test(from) ? from : null
  const hosts = walkthroughHosts()
  const bookable = hosts.filter((h) => h.url)
  const requestMode = bookable.length === 0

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
          <div className="r2-eyebrow"><span className="bk" />No plan needed</div>
          <h1 className="r2-h1">{WALKTHROUGH_LABEL}</h1>
          <p className="r2-lede">
            Ten minutes with one of the editors who write the briefs. We show you how a Radar file is built and how to use
            it, and we ask how you find companies today, so we build what investors actually need.
          </p>
        </div>
      </div>

      <div className="page-container r2-page" style={{ maxWidth: 860 }}>
        <section className="r2-sec">
          <div className="r2-sec-h">What we cover in ten minutes</div>
          <ol className="r2-steps">
            <li><div className="n">2 min</div><h4>Your sourcing</h4><p>Where early French AI companies reach you today, and what you miss.</p></li>
            <li><div className="n">4 min</div><h4>One brief, live</h4><p>Signals, strength, founders, and what remains unverified, on a real file.</p></li>
            <li><div className="n">2 min</div><h4>Alerts &amp; lists</h4><p>Tracking companies until they are worth a first call.</p></li>
            <li><div className="n">2 min</div><h4>Your questions</h4><p>Plans, coverage, and what you would want us to add.</p></li>
          </ol>
        </section>

        {!requestMode && (
          <section className="r2-sec">
            <div className="r2-sec-h">1 · Pick a slot</div>
            <div className="r2-cmp">
              {bookable.map((h) => (
                <div key={h.key}>
                  <h4>{h.name}</h4>
                  <p className="r2-mono-sm" style={{ marginBottom: 14 }}>{h.role}</p>
                  <a href={h.url!} target="_blank" rel="noopener noreferrer" className="r2-btn p">See available times →</a>
                </div>
              ))}
            </div>
            <p className="r2-note" style={{ marginTop: 10 }}>Booking opens our scheduling page in a new tab. You&apos;ll get a calendar invite with a video link.</p>
          </section>
        )}

        <section className="r2-sec">
          <div className="r2-sec-h">{requestMode ? "Request a walkthrough" : "2 · Help us prepare (optional, two minutes)"}</div>
          <p className="r2-note" style={{ marginTop: -8, marginBottom: 20 }}>
            {requestMode
              ? "Tell us when suits you and we'll email you a few times. The questions below are optional; they help us tailor the call."
              : "Answers go to the editor you're meeting. Every question except name and email is optional."}
          </p>
          <WalkthroughForm requestMode={requestMode} source={source} defaultName={name} defaultEmail={user?.email ?? ""} />
        </section>

        <p className="r2-note">
          Prefer to look first? <Link href="/sample-brief" className="r2-inline">Read a complete example brief</Link> or see{" "}
          <Link href="/how-it-works" className="r2-inline">how the Radar works</Link>.
        </p>
      </div>
      <SiteFooter />
    </div>
  )
}
