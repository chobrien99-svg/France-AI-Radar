import type { Metadata } from "next"
import Link from "next/link"
import { AppNav } from "@/components/app-nav"
import { SiteFooter } from "@/components/site-footer"
import { Monogram } from "@/components/radar/monogram"
import { MainColumn, Rail } from "@/components/radar/briefing"
import { NextStepChoice } from "@/components/radar/next-step-choice"
import { TrackSampleView } from "@/components/track-link"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { loadPublicSample } from "@/lib/public-sample"
import { loadBriefingData } from "@/lib/briefing-data"
import { formatDate, relativeDate, stageFrom, toneFor } from "@/lib/radar"
import { READINESS, readinessFor } from "@/lib/signal-strength"
import { bookingHref } from "@/lib/walkthrough"
import type { Venture } from "@/lib/types"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Sample briefing · France AI Radar",
  description: "Read one complete, real France AI Radar briefing, approved by our editors. No account needed.",
  alternates: { canonical: "/sample-brief" },
  // Not indexed until the editors decide (the company shown changes over time).
  robots: { index: false, follow: true },
}

/**
 * The public sample: one complete briefing anyone can read without an account.
 * Only a profile editors have approved as a sample can appear here (the most
 * recent strong signal wins, see lib/public-sample.ts). The route takes no
 * parameter, so no other company can be requested through it.
 */
export default async function SampleBriefPage() {
  const svc = await createServiceClient()
  const sample = await loadPublicSample(svc)
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!sample) {
    return (
      <div className="min-h-screen bg-background">
        <AppNav />
        <div className="page-container r2-page" style={{ maxWidth: 720 }}>
          <h1 className="font-serif text-[28px] font-bold">Our sample briefing is being updated</h1>
          <p className="r2-note" style={{ marginTop: 10 }}>
            Check back shortly, or <Link href={bookingHref("sample_unavailable")} className="r2-inline">book a 10-minute walkthrough</Link> and
            we&apos;ll show you a complete briefing live.
          </p>
        </div>
        <SiteFooter />
      </div>
    )
  }

  const { data: ventureRaw } = await svc
    .from("organizations")
    .select("*, cities!organizations_city_id_fkey(id, name), secondary_city:cities!organizations_secondary_city_id_fkey(id, name), organization_tags(id, tag, strength)")
    .eq("id", sample.id)
    .single()
  const venture = ventureRaw as Venture
  const data = await loadBriefingData(svc, venture)
  // Not part of the public sample: internal legal-entity notes.
  const profileData = data.profileData ? { ...data.profileData, entity_complexity: null } : null
  const bodyProps = { venture, ...data, profileData, blurPremium: false, blurNames: false, isAuthenticated: !!user }
  const readiness = READINESS[readinessFor({ signals: data.signals, hasBrief: !!profileData?.investor_brief })]
  const lastSignal = data.signals[0]?.signal_date ?? venture.last_signal_date
  const updated = (venture as unknown as { updated_at?: string | null }).updated_at ?? null

  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <TrackSampleView slug={venture.slug} signedIn={!!user} />

      <div className="r2-sample-bar">
        <div className="page-container">
          <strong>Sample briefing.</strong> A real, editor-approved Radar file, shown in full with no account. Every company on
          the Radar is researched the same way; how much a briefing contains depends on what can be verified.
        </div>
      </div>

      <div className="r2-hero">
        <div className="page-container r2-hero-in">
          <Link href="/how-it-works" className="r2-back">How a briefing is made</Link>
          <div className="r2-ph" style={{ gridTemplateColumns: "auto minmax(0, 1fr)" }}>
            <Monogram name={venture.name} tone={toneFor(venture.slug)} size="xl" imageUrl={(venture as unknown as { logo_url?: string | null }).logo_url} />
            <div style={{ minWidth: 0 }}>
              <div className="r2-eyebrow"><span className="bk" />{[data.sectorNames[0], data.place].filter(Boolean).join(" · ") || "AI Radar file"}</div>
              <h1 className="r2-h1">{venture.name}</h1>
              {venture.description && <p className="r2-lede">{venture.description}</p>}
              {venture.organization_tags.length > 0 && (
                <div className="r2-tags" style={{ paddingTop: 18 }}>
                  {venture.organization_tags.map((t) => <span key={t.id} className="r2-tag">{t.tag}</span>)}
                </div>
              )}
            </div>
          </div>
          <div className="r2-stats sm">
            <div className="r2-stat"><b>{stageFrom(venture.last_round)}</b><span>Stage</span></div>
            <div className="r2-stat"><b>{formatDate(venture.founded_date, { month: "short", year: "numeric" })}</b><span>Founded</span></div>
            <div className="r2-stat"><b>{data.signals.length || venture.signal_count}</b><span>Signals</span></div>
            <div className="r2-stat"><b>{relativeDate(lastSignal)}</b><span>Last signal</span></div>
            <div className="r2-stat" title={`${readiness.meaning} ${readiness.action}`}><b>{readiness.label}</b><span>Readiness</span></div>
            {updated && <div className="r2-stat"><b>{formatDate(updated)}</b><span>File updated</span></div>}
          </div>
        </div>
      </div>

      <div className="page-container r2-pbody">
        <div style={{ minWidth: 0 }}>
          <div className="r2-legend">
            <span><b>Evidence:</b> the signal timeline, founders, funding and programmes, with sources where public.</span>
            <span><b>Our assessment:</b> the investor brief, &ldquo;Why this matters&rdquo; and first-call preparation.</span>
          </div>
          <MainColumn {...bodyProps} />
          <NextStepChoice location="sample_brief" signedIn={!!user} />
        </div>
        <aside className="r2-rail">
          <Rail {...bodyProps} sectorNames={data.sectorNames} place={data.place} hideContact />
        </aside>
      </div>
      <SiteFooter />
    </div>
  )
}
