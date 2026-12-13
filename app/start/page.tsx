import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { AppNav } from "@/components/app-nav"
import { SiteFooter } from "@/components/site-footer"
import { Monogram } from "@/components/radar/monogram"
import { StrengthMeter } from "@/components/radar/strength-meter"
import { BookingCalendar } from "@/components/walkthrough/booking-calendar"
import { TrackLink } from "@/components/track-link"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { SITE_URL } from "@/lib/email"
import { loadSamplePool } from "@/lib/public-sample"
import { formatDate, signalLabel, toneFor } from "@/lib/radar"
import { FREE_TIER_LABEL, hasActiveAccess } from "@/lib/subscription"
import { WALKTHROUGH_LABEL, bookableHosts, bookingHref } from "@/lib/walkthrough"

export const dynamic = "force-dynamic"

export const metadata: Metadata = { title: "Start here · France AI Radar", robots: { index: false } }

/**
 * Guided activation (journey step 5): where new accounts land after
 * confirming their email. Strong sample briefings first, then the walkthrough
 * calendar, then plans.
 */
export default async function StartPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/signup?next=/start")

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, subscription_tier, subscription_status, trial_ends_at, is_admin")
    .eq("id", user.id)
    .maybeSingle()
  const paid = hasActiveAccess(profile)
  const first = (profile?.full_name ?? "").trim().split(/\s+/)[0]
  const pool = (await loadSamplePool(await createServiceClient())).slice(0, 6)
  const hosts = bookableHosts(SITE_URL)

  return (
    <div className="min-h-screen bg-background">
      <AppNav activePage="start" />
      <div className="r2-hero">
        <div className="page-container r2-hero-in">
          <div className="r2-eyebrow"><span className="bk" />{paid ? "Start here" : `Your free ${FREE_TIER_LABEL} account`}</div>
          <h1 className="r2-h1">{first ? `Welcome, ${first}.` : "Welcome."}</h1>
          <p className="r2-lede">
            Three ways to get value from the Radar in the next ten minutes: read a strong briefing, talk to the people who
            write them, then choose how much of the Radar you need.
          </p>
        </div>
      </div>

      <div className="page-container r2-page">
        <section className="r2-sec">
          <div className="r2-sec-h">1 · Read a strong briefing</div>
          {pool.length > 0 ? (
            <>
              <p className="r2-note" style={{ marginTop: -8, marginBottom: 18 }}>
                Real files our editors have approved as samples, most recent strong signal first.
                {paid ? "" : ` Your ${FREE_TIER_LABEL} account opens each one in full.`}
              </p>
              <div className="r2-grid">
                {pool.map((s) => (
                  <TrackLink key={s.id} href={`/startup/${s.slug}`} event="sample_briefing_clicked" location="start" className="r2-card" style={{ display: "block", color: "inherit" }}>
                    <div className="r2-card-top"><Monogram name={s.name} tone={toneFor(s.slug)} /></div>
                    <h3 className="r2-name">{s.name}</h3>
                    {s.description && <p className="r2-one">{s.description}</p>}
                    {s.latestStrong ? (
                      <div style={{ marginTop: 12 }}>
                        <StrengthMeter strength={s.latestStrong.strength} />
                        <p className="r2-mono-sm" style={{ marginTop: 6 }}>
                          {signalLabel(s.latestStrong.type)} · {formatDate(s.latestStrong.date)}
                        </p>
                        <p style={{ fontSize: 13.5, marginTop: 4 }}>{s.latestStrong.title}</p>
                      </div>
                    ) : s.latestSignalDate ? (
                      <p className="r2-mono-sm" style={{ marginTop: 12 }}>Last signal {formatDate(s.latestSignalDate)}</p>
                    ) : null}
                  </TrackLink>
                ))}
              </div>
            </>
          ) : (
            <p className="r2-note">Sample briefings are being prepared. <Link href="/sample-brief" className="r2-inline">Check the public sample</Link>.</p>
          )}
        </section>

        <section className="r2-sec">
          <div className="r2-sec-h">2 · {WALKTHROUGH_LABEL}</div>
          <p className="r2-note" style={{ marginTop: -8, marginBottom: 18 }}>
            Ten minutes with Chris or Helen: how to read a briefing, set alerts, and use the Radar alongside your other tools.
          </p>
          {hosts.length > 0 ? (
            <BookingCalendar hosts={hosts} location="start" />
          ) : (
            <TrackLink href={bookingHref("start")} event="walkthrough_clicked" location="start" className="r2-btn p">Request a walkthrough</TrackLink>
          )}
        </section>

        <section className="r2-sec">
          <div className="r2-sec-h">3 · {paid ? "Your plan" : "When you're ready"}</div>
          {paid ? (
            <p className="r2-note">
              Your plan is active. <Link href="/database" className="r2-inline">Open the database</Link> or set alerts from any briefing.
            </p>
          ) : (
            <div className="r2-choice">
              <div>
                <h4>Explorer</h4>
                <p>Browse the database and open three full profiles a month.</p>
                <Link href="/pricing" className="r2-btn o">See Explorer</Link>
              </div>
              <div>
                <h4>Professional</h4>
                <p>Every briefing and signal timeline, alerts, lists and CSV export.</p>
                <Link href="/pricing" className="r2-btn p">See Professional</Link>
              </div>
              <div>
                <h4>Enterprise</h4>
                <p>Team access and how the Radar fits your investment workflow.</p>
                <TrackLink href="/walkthrough?topic=enterprise&from=start" event="enterprise_contact_clicked" location="start" className="r2-btn o">Talk to us</TrackLink>
              </div>
            </div>
          )}
        </section>
      </div>
      <SiteFooter />
    </div>
  )
}
