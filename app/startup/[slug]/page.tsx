import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { canAccessFullProfile, canAccessPremiumFields, getProfileViewLimit, getExportLimit, canSaveAndList, canSetAlerts, hasActiveAccess } from "@/lib/subscription"
import { AddToListButton } from "@/components/startup/add-to-list-button"
import { ExportCsvButton } from "@/components/startup/export-csv-button"
import { BlurredText } from "@/components/blurred-gate"
import { Icon } from "@/components/radar/icons"
import { Monogram } from "@/components/radar/monogram"
import { StartupCardV2 } from "@/components/radar/cards"
import { ShortlistButton, AlertToggle, ShareButtonV2 } from "@/components/radar/profile-actions"
import { formatDate, relativeDate, stageFrom, toneFor } from "@/lib/radar"
import { isRadarOrg, loadRelatedStartups } from "@/lib/radar-data"
import { loadStartupShare, shareDescription, SITE_NAME } from "@/lib/share-meta"
import { AnalyticsPageTrack } from "@/components/analytics-page-track"
import { AnalyticsIdentifier } from "@/components/analytics-identifier"
import { READINESS, readinessFor } from "@/lib/signal-strength"
import { bookingHref } from "@/lib/walkthrough"
import { loadPublicSample } from "@/lib/public-sample"
import { loadBriefingData } from "@/lib/briefing-data"
import { MainColumn, Rail } from "@/components/radar/briefing"
import { FREE_TIER_LABEL } from "@/lib/subscription"
import type { Venture, Profile } from "@/lib/types"

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Page
// ------------------------------------------------------------------

// Force dynamic rendering — data changes frequently via admin
export const dynamic = "force-dynamic"

// What a shared link shows. Only public facts; companies not on the Radar get the site's generic preview.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const s = await loadStartupShare(await createServiceClient(), slug).catch(() => null)
  if (!s) return {}
  const title = `${s.name} · ${SITE_NAME}`
  const description = shareDescription(s)
  const url = `/startup/${s.slug}`
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: SITE_NAME, url, title, description },
    twitter: { card: "summary_large_image", title, description },
  }
}

export default async function StartupProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const supabase = await createClient()

  // Auth + profile
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let profile: Profile | null = null
  if (user) {
    const { data } = await supabase
      .from("profiles")
      .select("id, email, full_name, subscription_tier, subscription_status, stripe_customer_id, subscription_period_end, trial_ends_at, is_admin")
      .eq("id", user.id)
      .single()
    profile = data
  }

  const isAdmin = !!(profile as Record<string, unknown> | null)?.is_admin
  const hasActiveSub = hasActiveAccess(profile)
  const tier = hasActiveSub ? (profile?.subscription_tier ?? "explorer") : "none"
  let canFull = hasActiveSub && canAccessFullProfile(tier)
  let canPremium = isAdmin || canAccessPremiumFields(tier)
  const canSave = canSaveAndList(tier)
  const canAlert = canSetAlerts(tier)

  // Fetch venture first (needed for view tracking)
  const period = new Date().toISOString().slice(0, 7) // YYYY-MM

  // Fetch venture — admins can see any status, others only active
  const svcForRead = await createServiceClient()
  let ventureQuery = svcForRead
    .from("organizations")
    .select("*, cities!organizations_city_id_fkey(id, name), secondary_city:cities!organizations_secondary_city_id_fkey(id, name), organization_tags(id, tag, strength)")
    .eq("slug", slug)
    .eq("organization_type", "startup")

  if (!isAdmin) {
    ventureQuery = ventureQuery.eq("status", "active")
  }

  const { data: ventureRaw, error: ventureError } = await ventureQuery.single()

  if (ventureError) {
    console.error("Venture query error:", ventureError.message, ventureError.code)
  }

  if (!ventureRaw) notFound()
  const venture = ventureRaw as Venture
  // Navigator-only companies share the table but aren't Radar profiles; admins can still open them.
  const onRadar = await isRadarOrg(svcForRead, venture.id)
  if (!onRadar && !isAdmin) notFound()

  // Approved sample briefings (lib/public-sample.ts): every signed-in account,
  // free Reader included, can read them in full.
  const { data: sampleRow } = await svcForRead
    .from("organization_profiles")
    .select("is_public_sample")
    .eq("organization_id", venture.id)
    .maybeSingle()
  const isSample = !!sampleRow?.is_public_sample && (venture as unknown as { status?: string }).status === "active" && onRadar
  const sampleUnlocked = isSample && !!user
  // Visitors without an account: is this the briefing currently public at /sample-brief?
  const isPublicNow = isSample && !user && (await loadPublicSample(svcForRead))?.id === venture.id
  if (sampleUnlocked) {
    canFull = true
    canPremium = true
  }

  // Profile view tracking for Explorer tier
  const viewLimit = getProfileViewLimit(tier)
  let profileViewsUsed = 0
  let hasViewAccess = canFull

  if (sampleUnlocked) {
    // Sample briefings never count against a monthly view limit.
    hasViewAccess = true
  } else if (user && viewLimit !== null && viewLimit > 0) {
    const { data: viewCount } = await supabase
      .rpc("record_profile_view", {
        p_user_id: user.id,
        p_organization_id: venture.id,
        p_period: period,
      })
    profileViewsUsed = viewCount ?? 0
    hasViewAccess = profileViewsUsed <= viewLimit
  } else if (viewLimit === null) {
    hasViewAccess = true
  } else {
    hasViewAccess = false
  }

  // Export quota
  const exportLimit = getExportLimit(tier)
  let exportRemaining: number | null = null
  if (user && exportLimit !== null && exportLimit > 0) {
    const { data: usage } = await supabase
      .from("export_usage")
      .select("export_count")
      .eq("user_id", user.id)
      .eq("period", period)
      .maybeSingle()
    exportRemaining = exportLimit - (usage?.export_count ?? 0)
  } else if (exportLimit === null) {
    exportRemaining = null
  }

  // Startup data is read with the service client: the tables aren't publicly
  // readable, and what each visitor sees is gated below (blurPremium etc.).
  const [{ signals, founders, programs, investors, profileData, tech, sectorNames, place }, related] = await Promise.all([
    loadBriefingData(svcForRead, venture),
    loadRelatedStartups(svcForRead, venture.id, venture.city_id),
  ])

  // Check watchlist status
  let isBookmarked = false
  let hasAlert = false
  if (user) {
    const [{ data: wl }, { data: al }] = await Promise.all([
      supabase.from("watchlist").select("id").eq("user_id", user.id).eq("organization_id", venture.id).maybeSingle(),
      supabase.from("alerts").select("id").eq("user_id", user.id).eq("organization_id", venture.id).maybeSingle(),
    ])
    isBookmarked = !!wl
    hasAlert = !!al
  }

  const lastSignal = signals[0]?.signal_date ?? venture.last_signal_date
  const blurPremium = !canFull || !canPremium
  // Founder names: any member with an active plan (as in the Database); blurred for everyone else.
  const blurNames = !(isAdmin || hasActiveSub || sampleUnlocked)
  const limitHit = canFull && !hasViewAccess
  const readiness = READINESS[readinessFor({ signals, hasBrief: !!profileData?.investor_brief })]
  const bodyProps = { venture, signals, founders, programs, investors, profileData, tech, blurPremium, blurNames, isAuthenticated: !!user }

  return (
    <main>
      {user && profile && (
        <AnalyticsIdentifier
          userId={user.id}
          email={profile.email ?? null}
          tier={tier}
          isAdmin={isAdmin}
        />
      )}
      <AnalyticsPageTrack
        event={hasViewAccess ? "profile_viewed" : "profile_view_limit_hit"}
        slug={venture.slug}
        tier={tier}
      />

      {!onRadar && (
        <div className="page-container" style={{ padding: "10px 0", fontSize: 13 }}>
          <strong>Not on the Radar.</strong> This is a Navigator record: only admins can see this page.{" "}
          <Link href="/admin/startups/import" className="r2-inline">Bring it onto the Radar with a Claude draft</Link>
        </div>
      )}
      {isSample && !hasActiveSub && !isAdmin && (
        <SampleBanner signedIn={!!user} slug={venture.slug} publicNow={isPublicNow} />
      )}
      {/* ---------------- Header band ---------------- */}
      <div className="r2-hero">
        <div className="page-container r2-hero-in">
          <Link href="/database" className="r2-back"><Icon name="back" size={13} /> Database</Link>
          <div className="r2-ph">
            <Monogram name={venture.name} tone={toneFor(venture.slug)} size="xl" imageUrl={(venture as unknown as { logo_url?: string | null }).logo_url} />
            <div style={{ minWidth: 0 }}>
              <div className="r2-eyebrow"><span className="bk" />{[sectorNames[0], place].filter(Boolean).join(" · ") || "AI Radar file"}</div>
              <h1 className="r2-h1">{venture.name}</h1>
              {venture.description && <p className="r2-lede">{venture.description}</p>}
              {venture.organization_tags.length > 0 && (
                <div className="r2-tags" style={{ paddingTop: 18 }}>
                  {venture.organization_tags.map((t) => <span key={t.id} className="r2-tag">{t.tag}</span>)}
                </div>
              )}
            </div>
            <div className="r2-ph-acts">
              {isAdmin && (
                <Link href={`/admin/startups/${venture.id}/edit`} className="r2-btn s">Edit</Link>
              )}
              {canSave && <ShortlistButton startupId={venture.id} initialSaved={isBookmarked} isLoggedIn={!!user} />}
              {canAlert ? (
                <AlertToggle startupId={venture.id} initialAlert={hasAlert} isLoggedIn={!!user} />
              ) : (
                <Link href="/pricing" className="r2-btn s"><Icon name="bell" size={14} />Alert</Link>
              )}
              <ShareButtonV2 slug={venture.slug} name={venture.name} />
            </div>
          </div>
          <div className="r2-stats sm">
            <div className="r2-stat"><b>{stageFrom(venture.last_round)}</b><span>Stage</span></div>
            <div className="r2-stat"><b>{formatDate(venture.founded_date, { month: "short", year: "numeric" })}</b><span>Founded</span></div>
            <div className="r2-stat"><b>{signals.length || venture.signal_count}</b><span>Signals</span></div>
            <div className="r2-stat"><b>{relativeDate(lastSignal)}</b><span>Last signal</span></div>
            <div className="r2-stat" title={`${readiness.meaning} ${readiness.action}`}>
              <b>{readiness.label}</b>
              <span><Link href="/how-it-works#readiness" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>Readiness</Link></span>
            </div>
            {profileData?.est_next_raise && (
              <div className="r2-stat"><b><BlurredText blur={blurPremium}>{profileData.est_next_raise}</BlurredText></b><span>Est. next raise</span></div>
            )}
          </div>
        </div>
      </div>

      {/* ---------------- Body ---------------- */}
      <div className="page-container r2-pbody">
        <div style={{ minWidth: 0 }}>
          {limitHit ? (
            <UpgradeGate viewsUsed={profileViewsUsed} viewLimit={viewLimit} />
          ) : (
            <MainColumn {...bodyProps} />
          )}
        </div>

        <aside className="r2-rail">
          {!limitHit && <Rail {...bodyProps} sectorNames={sectorNames} place={place} />}
          {canSave && (
            <>
              <ExportCsvButton slug={venture.slug} isLoggedIn={!!user} tier={tier} remaining={exportRemaining} className="r2-btn o w-full" />
              <AddToListButton startupId={venture.id} isLoggedIn={!!user} className="r2-btn o w-full" />
            </>
          )}
        </aside>
      </div>

      {sampleUnlocked && !hasActiveSub && !isAdmin && (
        <div className="page-container" style={{ paddingBottom: 56 }}>
          <div className="r2-upsell" style={{ marginTop: 0 }}>
            <h5>That was a complete Radar briefing</h5>
            <p>
              Every company on the Radar follows the same method. How much a brief contains depends on what can be
              verified: some files are early traces, others are ready for a first call. Questions about whether it fits
              your workflow? Talk to us for ten minutes, or choose a plan.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link href="/start" className="r2-btn o">More sample briefings</Link>
              <Link href={bookingHref("sample_profile_end")} className="r2-btn p">Book a 10-minute Radar walkthrough</Link>
              <Link href="/pricing" className="r2-btn o">Choose a plan</Link>
            </div>
          </div>
        </div>
      )}

      {related.length > 0 && (
        <div className="page-container r2-more">
          <div className="r2-more-h">
            <h3>More on the Radar</h3>
            <Link href="/database" className="r2-f-reset">All startups →</Link>
          </div>
          {hasActiveSub ? (
            <div className="r2-grid">
              {related.map((r) => (
                <StartupCardV2 key={r.id} s={r} saved={false} canShortlist={false} showSignalTitle={canPremium} />
              ))}
            </div>
          ) : (
            <>
              {/* Filler only: related startups' names and descriptions aren't sent to visitors without access. */}
              <div className="r2-grid" aria-hidden>
                {related.map((_, i) => (
                  // Position keys: the real IDs would identify the hidden startups.
                  <div key={i} className="r2-card r2-blur">
                    <div className="r2-card-top"><Monogram name="· ·" tone="light" /></div>
                    <h3 className="r2-name">Lorem ipsum</h3>
                    <p className="r2-one">Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p>
                    <div className="r2-tags"><span className="r2-tag">Lorem</span></div>
                  </div>
                ))}
              </div>
              <p className="r2-note" style={{ marginTop: 12, textAlign: "center" }}>
                Related startups are part of every AI Radar plan. <Link href="/pricing">See plans →</Link>
              </p>
            </>
          )}
        </div>
      )}
    </main>
  )
}

// ------------------------------------------------------------------
// Showcase banner: explains the open example and what comes next
// ------------------------------------------------------------------

function SampleBanner({ signedIn, slug, publicNow }: { signedIn: boolean; slug: string; publicNow: boolean }) {
  return (
    <div className="r2-sample-bar">
      <div className="page-container" style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", alignItems: "center", justifyContent: "space-between" }}>
        {signedIn ? (
          <span>
            <strong>Sample briefing, open to {FREE_TIER_LABEL} accounts.</strong> A real, editor-reviewed Radar file shown in
            full. Briefings vary in depth with what can be verified.
          </span>
        ) : publicNow ? (
          <span>
            <strong>This is our public sample briefing.</strong> Read it in full, no account needed.
          </span>
        ) : (
          <span>
            <strong>This is one of our sample briefings.</strong> A free {FREE_TIER_LABEL} account opens it in full, no card needed.
          </span>
        )}
        <span style={{ display: "flex", gap: 14 }}>
          {signedIn ? (
            <Link href={bookingHref("sample_banner")}>Book a 10-minute walkthrough</Link>
          ) : publicNow ? (
            <Link href="/sample-brief">Read it in full</Link>
          ) : (
            <Link href={`/auth/signup?next=${encodeURIComponent(`/startup/${slug}`)}`}>Create a free {FREE_TIER_LABEL} account</Link>
          )}
          <Link href="/how-it-works">How a briefing is made</Link>
        </span>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------
// Upgrade gate (Explorer monthly view limit reached)
// ------------------------------------------------------------------

function UpgradeGate({ viewsUsed, viewLimit }: { viewsUsed: number; viewLimit: number | null }) {
  return (
    <div className="r2-upsell" style={{ marginTop: 0 }}>
      <h5>
        {viewLimit !== null
          ? `You've viewed ${viewsUsed} of ${viewLimit} profiles this month`
          : "Full investor brief is Professional-only"}
      </h5>
      <p>Upgrade to Professional for unlimited profile views, full signal timelines, founder analysis, and investor briefs.</p>
      <Link href="/pricing" className="r2-btn p">Upgrade to Professional</Link>
    </div>
  )
}

