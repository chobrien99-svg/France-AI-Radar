import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { canAccessFullProfile, canAccessPremiumFields, getProfileViewLimit, getExportLimit, canSaveAndList, canSetAlerts, hasActiveAccess } from "@/lib/subscription"
import type { OrganizationProfile } from "@/lib/types"
import { AddToListButton } from "@/components/startup/add-to-list-button"
import { ExportCsvButton } from "@/components/startup/export-csv-button"
import { BlurredText } from "@/components/blurred-gate"
import { Icon } from "@/components/radar/icons"
import { Monogram } from "@/components/radar/monogram"
import { StartupCardV2 } from "@/components/radar/cards"
import { ShortlistButton, AlertToggle, ShareButtonV2 } from "@/components/radar/profile-actions"
import { formatDate, formatEur, founderTags, relativeDate, signalColor, signalLabel, stageFrom, toneFor } from "@/lib/radar"
import { isRadarOrg, loadRelatedStartups } from "@/lib/radar-data"
import { loadStartupShare, shareDescription, SITE_NAME } from "@/lib/share-meta"
import { loadRoundInvestors } from "@/lib/investors"
import { loadTechnicalProfile, type TechnicalProfile, type TermLink } from "@/lib/technical-profile"
import { CLAIMS, FACETS, MATURITIES, POSITIONINGS, PRODUCT_ROLES, familyLabel, labelFor } from "@/lib/taxonomy"
import { AnalyticsPageTrack } from "@/components/analytics-page-track"
import { AnalyticsIdentifier } from "@/components/analytics-identifier"
import { StrengthMeter } from "@/components/radar/strength-meter"
import { FirstCallSection } from "@/components/radar/first-call"
import { READINESS, readinessFor, signalRelevance } from "@/lib/signal-strength"
import { bookingHref } from "@/lib/walkthrough"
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

  // The showcase brief: one editor-chosen, published profile that every
  // signed-in account can read in full before choosing a plan.
  const { data: showcaseRow } = await svcForRead
    .from("organization_profiles")
    .select("is_showcase")
    .eq("organization_id", venture.id)
    .maybeSingle()
  const isShowcase = !!showcaseRow?.is_showcase && (venture as unknown as { status?: string }).status === "active" && onRadar
  const showcaseUnlocked = isShowcase && !!user
  if (showcaseUnlocked) {
    canFull = true
    canPremium = true
  }

  // Profile view tracking for Explorer tier
  const viewLimit = getProfileViewLimit(tier)
  let profileViewsUsed = 0
  let hasViewAccess = canFull

  if (showcaseUnlocked) {
    // The showcase never counts against a monthly view limit.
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
  const { data: signalsRaw } = await svcForRead
    .from("signals")
    .select("id, organization_id, signal_date, signal_type, strength, title, description, source_name, source_url")
    .eq("organization_id", venture.id)
    .order("signal_date", { ascending: false })

  const signals = signalsRaw ?? []

  // Fetch founders via junction table
  const { data: foundersRaw } = await svcForRead
    .from("organization_people")
    .select("role, people(*)")
    .eq("organization_id", venture.id)
    .eq("is_founder", true)

  // Fetch programs
  const { data: programsRaw } = await svcForRead
    .from("program_organizations")
    .select("id, membership_role, notes, program_editions(name, cohort_label, year, programs(name, program_type))")
    .eq("organization_id", venture.id)

  const programs = (programsRaw ?? []).map((row: Record<string, unknown>) => {
    const ed = Array.isArray(row.program_editions)
      ? (row.program_editions as Record<string, unknown>[])[0]
      : (row.program_editions as Record<string, unknown> | null)
    const prog = ed
      ? (Array.isArray(ed.programs) ? (ed.programs as Record<string, unknown>[])[0] : ed.programs as Record<string, unknown> | null)
      : null
    return {
      id: row.id as string,
      program_name: (prog?.name as string) ?? "Unknown",
      program_type: (prog?.program_type as string) ?? "other",
      edition_label: (ed?.cohort_label as string) ?? (ed?.name as string) ?? null,
      year: (ed?.year as number) ?? null,
      membership_role: row.membership_role as string | null,
    }
  })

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

  // Fetch profile data separately
  const { data: profileDataRaw } = await svcForRead
    .from("organization_profiles")
    .select("*")
    .eq("organization_id", venture.id)
    .maybeSingle()

  const profileData = profileDataRaw as OrganizationProfile | null

  const founders = (foundersRaw ?? []).map((row: Record<string, unknown>) => {
    const p = (Array.isArray(row.people) ? row.people[0] : row.people) as Record<string, unknown> | null
    if (!p) return null
    return {
      id: p.id as string,
      full_name: p.full_name as string,
      slug: (p.slug as string | null) ?? null,
      role: (row.role as string | null) ?? null,
      short_bio: (p.short_bio as string | null) ?? null,
      bio: (p.bio as string | null) ?? null,
      linkedin_url: (p.linkedin_url as string | null) ?? null,
      previous_exits: (p.previous_exits as number) ?? 0,
      big_tech_employer: (p.big_tech_employer as string | null) ?? null,
      academic_lab: (p.academic_lab as string | null) ?? null,
      has_phd: !!p.has_phd,
      is_repeat_founder: !!p.is_repeat_founder,
      has_big_tech_background: !!p.has_big_tech_background,
    }
  }).filter(Boolean) as Array<{
    id: string
    full_name: string
    slug: string | null
    role: string | null
    short_bio: string | null
    bio: string | null
    linkedin_url: string | null
    previous_exits: number
    big_tech_employer: string | null
    academic_lab: string | null
    has_phd: boolean
    is_repeat_founder: boolean
    has_big_tech_background: boolean
  }>

  // Primary sector + related startups
  const [{ data: sectorRows }, related, tech, { data: roundRows }] = await Promise.all([
    svcForRead.from("organization_sectors").select("is_primary, sectors(name)").eq("organization_id", venture.id),
    loadRelatedStartups(svcForRead, venture.id, venture.city_id),
    loadTechnicalProfile(svcForRead, venture.id),
    svcForRead.from("funding_rounds").select("id").eq("organization_id", venture.id).order("announced_date", { ascending: false, nullsFirst: false }),
  ])
  // Every investor across the rounds, latest round first, each listed once (lead if it led any round)
  const roundIds = ((roundRows ?? []) as { id: string }[]).map((r) => r.id)
  const byRound = await loadRoundInvestors(svcForRead, roundIds)
  const investors: { name: string; is_lead: boolean }[] = []
  for (const id of roundIds) {
    for (const inv of byRound[id] ?? []) {
      const seen = investors.find((x) => x.name === inv.name)
      if (seen) seen.is_lead ||= inv.is_lead
      else investors.push({ name: inv.name, is_lead: inv.is_lead })
    }
  }
  const sectorNames = ((sectorRows ?? []) as Array<{ is_primary: boolean; sectors: { name: string } | { name: string }[] | null }>)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((r) => (Array.isArray(r.sectors) ? r.sectors[0] : r.sectors)?.name)
    .filter(Boolean) as string[]

  const secondaryCity = (venture as unknown as { secondary_city?: { name: string } | null }).secondary_city?.name
  const place = [venture.cities?.name, secondaryCity].filter(Boolean).join(" & ")
  const lastSignal = signals[0]?.signal_date ?? venture.last_signal_date
  const blurPremium = !canFull || !canPremium
  // Founder names: any member with an active plan (as in the Database); blurred for everyone else.
  const blurNames = !(isAdmin || hasActiveSub || showcaseUnlocked)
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
      {isShowcase && !hasActiveSub && !isAdmin && (
        <ShowcaseBanner signedIn={!!user} slug={venture.slug} />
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

      {showcaseUnlocked && !hasActiveSub && !isAdmin && (
        <div className="page-container" style={{ paddingBottom: 56 }}>
          <div className="r2-upsell" style={{ marginTop: 0 }}>
            <h5>That was a complete Radar brief</h5>
            <p>
              Every company on the Radar follows the same method. How much a brief contains depends on what can be
              verified: some files are early traces, others are ready for a first call. Questions about whether it fits
              your workflow? Talk to us for ten minutes, or choose a plan.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link href={bookingHref("showcase_end")} className="r2-btn p">Book a 10-minute Radar walkthrough</Link>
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

function ShowcaseBanner({ signedIn, slug }: { signedIn: boolean; slug: string }) {
  return (
    <div className="r2-sample-bar">
      <div className="page-container" style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", alignItems: "center", justifyContent: "space-between" }}>
        {signedIn ? (
          <span>
            <strong>Example brief, open to every account.</strong> This is a real, editor-reviewed Radar file shown in
            full. Briefs vary in depth with what can be verified.
          </span>
        ) : (
          <span>
            <strong>This is our example brief.</strong> Create a free account to read it in full, no plan or card needed.
          </span>
        )}
        <span style={{ display: "flex", gap: 14 }}>
          {signedIn ? (
            <Link href={bookingHref("showcase_banner")}>Book a 10-minute walkthrough</Link>
          ) : (
            <Link href={`/auth/signup?next=${encodeURIComponent(`/startup/${slug}`)}`}>Create a free account</Link>
          )}
          <Link href="/how-it-works">How a brief is made</Link>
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

// ------------------------------------------------------------------
// Types
// ------------------------------------------------------------------

type Signal = {
  id: string
  organization_id: string
  signal_date: string
  signal_type: string
  strength: number
  title: string
  description: string | null
  source_name?: string | null
  source_url?: string | null
}

/** Only link out to real web pages */
function safeUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url.trim()) ? url.trim() : null
}

function sourceLabel(g: Signal, url: string): string {
  if (g.source_name) return g.source_name
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return "Source"
  }
}

type FounderLocal = {
  id: string
  full_name: string
  slug: string | null
  role: string | null
  short_bio: string | null
  bio: string | null
  linkedin_url: string | null
  previous_exits: number
  big_tech_employer: string | null
  academic_lab: string | null
  has_phd: boolean
  is_repeat_founder: boolean
  has_big_tech_background: boolean
}

type ProgramLink = {
  id: string
  program_name: string
  program_type: string
  edition_label: string | null
  year: number | null
  membership_role: string | null
}

type BodyProps = {
  venture: Venture
  signals: Signal[]
  founders: FounderLocal[]
  programs: ProgramLink[]
  /** Investors across the funding rounds, latest round first */
  investors: { name: string; is_lead: boolean }[]
  profileData: OrganizationProfile | null
  tech: TechnicalProfile
  blurPremium: boolean
  /** Founder names and links: blurred without an active plan */
  blurNames: boolean
  isAuthenticated: boolean
}

const PROGRAM_TYPE_LABELS: Record<string, string> = {
  accelerator: "Accelerator",
  incubator: "Incubator",
  france_2030: "France 2030",
  competition: "Competition",
  grant_program: "Grant Program",
  government: "Government",
  university: "University",
  corporate: "Corporate",
  other: "Program",
}

/** Signals shown before the timeline is blurred for non-Professional readers (0 = whole timeline) */
const FREE_SIGNALS = 0

// ------------------------------------------------------------------
// Main column: brief, timeline, product & market, strategy, legal
// ------------------------------------------------------------------

function MainColumn({ signals, profileData, tech, blurPremium, isAuthenticated }: BodyProps) {
  const pm = [
    ["What they're building", profileData?.product_description],
    ["Target market", profileData?.target_market],
    ["Competitive landscape", profileData?.competitive_landscape],
  ].filter(([, v]) => v) as [string, string][]
  const strategy = [
    ["Technical thesis", profileData?.technical_thesis],
    ["Current strategy", profileData?.current_strategy],
    ["Business model", profileData?.business_model_hypothesis],
  ].filter(([, v]) => v) as [string, string][]
  const gated = blurPremium && signals.length > FREE_SIGNALS

  return (
    <>
      {profileData?.investor_brief && (
        <section className="r2-sec">
          <div className="r2-sec-h">Investor brief</div>
          <div className="r2-prose">
            {profileData.investor_brief.split(/\n\n+/).map((para, i) => (
              <p key={i}><BlurredText blur={blurPremium}>{para}</BlurredText></p>
            ))}
          </div>
          {profileData.analyst_note && (
            <div className="r2-why">
              <div className="k">Why this matters</div>
              <p><BlurredText blur={blurPremium}>{profileData.analyst_note}</BlurredText></p>
            </div>
          )}
        </section>
      )}

      {signals.length > 0 && (
        <section className="r2-sec">
          <div className="r2-sec-h">Signal timeline</div>
          <div className="r2-tl" style={gated ? { minHeight: 300 } : undefined}>
            {signals.map((g, i) => {
              const hidden = gated && i >= FREE_SIGNALS
              // Gated rows are filler only: the real signal never leaves the server.
              if (hidden) {
                return (
                  <div key={g.id} className="r2-tl-row r2-blur" aria-hidden>
                    <div className="dt">Lorem 2026</div>
                    <div className="r2-cat">Lorem ipsum</div>
                    <div>
                      <h4>Lorem ipsum dolor sit amet consectetur</h4>
                      <p>Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor.</p>
                    </div>
                  </div>
                )
              }
              return (
                <div key={g.id} className="r2-tl-row">
                  <div className="dt">{formatDate(g.signal_date)}</div>
                  <div>
                    <div className="r2-cat" style={{ color: signalColor(g.signal_type) }}>{signalLabel(g.signal_type)}</div>
                    <StrengthMeter strength={g.strength} />
                  </div>
                  <div>
                    <h4>{g.title}</h4>
                    {g.description && <p>{g.description}</p>}
                    {signalRelevance(g.signal_type) && <p className="r2-rel">{signalRelevance(g.signal_type)}</p>}
                    {safeUrl(g.source_url) ? (
                      <a className="r2-src" href={safeUrl(g.source_url)!} target="_blank" rel="noopener noreferrer">
                        Source: {sourceLabel(g, safeUrl(g.source_url)!)} <Icon name="external" size={11} />
                      </a>
                    ) : g.source_name ? (
                      <span className="r2-src">Source: {g.source_name}</span>
                    ) : null}
                  </div>
                </div>
              )
            })}
            {gated && (
              <div className="r2-gate">
                <h5>
                  {signals.length - FREE_SIGNALS}{FREE_SIGNALS > 0 ? " more" : ""} signal{signals.length - FREE_SIGNALS !== 1 ? "s" : ""} on file
                </h5>
                <p>Full timelines are part of the Professional plan. <Link href="/sample-brief">See an unlocked example</Link>.</p>
                <Link href="/pricing" className="r2-btn p">See plans</Link>
              </div>
            )}
          </div>
        </section>
      )}

      <FirstCallSection
        knownFacts={profileData?.known_facts}
        openQuestions={profileData?.open_questions}
        firstCallQuestions={profileData?.first_call_questions}
        blur={blurPremium}
      />

      <TechnicalSection tech={tech} profileData={profileData} blurPremium={blurPremium} />

      {pm.length > 0 && (
        <section className="r2-sec">
          <div className="r2-sec-h">Product &amp; market</div>
          <div className={"r2-pm" + (pm.length === 2 ? " two" : "")}>
            {pm.map(([k, v]) => (
              <div key={k}><div className="r2-lbl">{k}</div><p><BlurredText blur={blurPremium}>{v}</BlurredText></p></div>
            ))}
          </div>
        </section>
      )}

      {strategy.length > 0 && (
        <section className="r2-sec">
          <div className="r2-sec-h">Strategy</div>
          <div className={"r2-pm" + (strategy.length === 2 ? " two" : "")}>
            {strategy.map(([k, v]) => (
              <div key={k}><div className="r2-lbl">{k}</div><p><BlurredText blur={blurPremium}>{v}</BlurredText></p></div>
            ))}
          </div>
        </section>
      )}

      {profileData?.entity_complexity && (
        <section className="r2-sec">
          <div className="r2-sec-h">Legal</div>
          <div className="r2-prose"><p><BlurredText blur={blurPremium}>{profileData.entity_complexity}</BlurredText></p></div>
        </section>
      )}

      {blurPremium && !gated && (
        <div className="r2-upsell">
          {isAuthenticated ? (
            <>
              <h5>Unlock the full intelligence brief</h5>
              <p>Upgrade to Professional for unblurred investor briefs, signal timelines, founder analysis, and contact details.</p>
              <Link href="/pricing" className="r2-btn p">Upgrade to Professional</Link>
            </>
          ) : (
            <>
              <h5>Get the full picture on this startup</h5>
              <p>
                Sign up for AI Radar to access investor briefs, signal timelines, first-call preparation, founder
                intelligence and funding data. <Link href="/sample-brief" className="r2-inline">Read a complete example brief first →</Link>
              </p>
              <div className="flex items-center justify-center gap-2">
                <Link href="/pricing" className="r2-btn p">View plans</Link>
                <Link href="/auth/signup" className="r2-btn o">Create account</Link>
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------------
// Technical profile: layers, positioning, grouped term chips, claims.
// Shown only once something is classified; unknown stays unknown.
// ------------------------------------------------------------------

/** Marks a chip that is used rather than developed, or not yet verified */
function termNote(t: TermLink): string | null {
  const notes = [
    t.kind !== "develops" ? t.kind : null,
    t.evidenceStatus === "inferred" || t.evidenceStatus === "unverified" ? t.evidenceStatus : null,
  ].filter(Boolean)
  return notes.length ? notes.join(", ") : null
}

function TechnicalSection({ tech, profileData, blurPremium }: { tech: TechnicalProfile; profileData: OrganizationProfile | null; blurPremium: boolean }) {
  const facts = [
    ["Positioning", labelFor(POSITIONINGS, profileData?.technology_positioning)],
    ["Product role", labelFor(PRODUCT_ROLES, profileData?.ai_product_role)],
    ["Maturity", labelFor(MATURITIES, profileData?.technology_maturity)],
  ].filter(([, v]) => v) as [string, string][]
  const groups = FACETS.map((f) => ({ ...f, links: tech.terms.filter((t) => t.term.facet === f.value) })).filter((g) => g.links.length > 0)
  const differentiation = profileData?.technology_differentiation
  if (!tech.primary && tech.secondary.length === 0 && groups.length === 0 && tech.claims.length === 0 && facts.length === 0 && !differentiation) return null

  const unverified = (e: { evidenceStatus: string }) => e.evidenceStatus === "inferred" || e.evidenceStatus === "unverified"

  return (
    <section className="r2-sec">
      <div className="r2-sec-h">Technical profile</div>
      <div className="r2-pm two">
        <div>
          <div className="r2-lbl">Primary technical layer</div>
          <p style={{ fontWeight: 600 }}>
            {tech.primary?.layer.label ?? "Not yet classified"}
            {tech.primary && unverified(tech.primary) && <span className="r2-mono-sm"> · {tech.primary.evidenceStatus}</span>}
          </p>
          {tech.secondary.length > 0 && (
            <>
              <div className="r2-lbl" style={{ marginTop: 12 }}>Secondary layers</div>
              <p>{tech.secondary.map((l) => l.layer.label).join(" · ")}</p>
            </>
          )}
        </div>
        {facts.length > 0 && (
          <div>
            {facts.map(([k, v]) => (
              <div key={k} className="r2-kv"><span className="k">{k}</span><span className="v">{v}</span></div>
            ))}
          </div>
        )}
      </div>

      {groups.map((g) => (
        <div key={g.value} style={{ marginTop: 18 }}>
          <div className="r2-lbl">{g.label}</div>
          <div className="r2-tags" style={{ paddingTop: 6 }}>
            {g.links.map((t) => {
              const note = termNote(t)
              return (
                <span
                  key={t.id}
                  className="r2-tag"
                  title={[g.value === "specialization" ? familyLabel(t.term.family) : null, t.term.definition, t.isCore ? "Core to the product" : null].filter(Boolean).join(" · ") || undefined}
                >
                  {t.term.label}{t.isCore ? " ★" : ""}{note ? ` (${note})` : ""}
                </span>
              )
            })}
          </div>
        </div>
      ))}

      {tech.claims.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div className="r2-lbl">Proprietary technology (claimed)</div>
          <div className="r2-tags" style={{ paddingTop: 6 }}>
            {tech.claims.map((c) => (
              <span key={c.id} className="r2-tag">
                <BlurredText blur={blurPremium}>{labelFor(CLAIMS, c.claim)}{unverified(c) ? ` (${c.evidenceStatus})` : ""}</BlurredText>
              </span>
            ))}
          </div>
        </div>
      )}

      {differentiation && (
        <div style={{ marginTop: 18 }}>
          <div className="r2-lbl">Technology differentiation</div>
          <p><BlurredText blur={blurPremium}>{differentiation}</BlurredText></p>
        </div>
      )}
    </section>
  )
}

// ------------------------------------------------------------------
// Right rail: founders, funding, programmes, facts on file
// ------------------------------------------------------------------

function Rail({ venture, founders, programs, investors, profileData, tech, blurPremium, blurNames, sectorNames, place }: BodyProps & { sectorNames: string[]; place: string }) {
  const hasFunding = venture.total_raised_eur || venture.last_round || investors.length > 0 || profileData?.est_next_raise || profileData?.fundraising_signal_summary
  const website = venture.website?.replace(/^https?:\/\//, "").replace(/\/$/, "")

  return (
    <>
      {founders.length > 0 && (
        <div className="r2-box">
          <div className="r2-box-h"><span className="r2-lbl">Founding team</span><span className="r2-mono-sm">{founders.length}</span></div>
          <div className="r2-box-b">
            {founders.map((f) => {
              const tags = founderTags(f)
              const inner = (
                <>
                  {/* Initials would reveal the gated name, so show neutral dots instead. */}
                  <Monogram name={blurNames ? "· ·" : f.full_name} tone="light" size="sm" round />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="nm"><BlurredText blur={blurNames}>{f.full_name}</BlurredText></div>
                    {f.role && <div className="rl"><BlurredText blur={blurPremium}>{f.role}</BlurredText></div>}
                    {!blurPremium && tags.length > 0 && <div className="tg">{tags.map((t) => <span key={t} className="r2-tag">{t}</span>)}</div>}
                  </div>
                </>
              )
              return f.slug && !blurNames ? (
                <Link key={f.id} href={`/founder/${f.slug}`} className="r2-person">
                  {inner}
                  <span style={{ color: "var(--muted-foreground)", paddingTop: 4 }}><Icon name="arrow" size={13} /></span>
                </Link>
              ) : (
                <div key={f.id} className="r2-person">{inner}</div>
              )
            })}
          </div>
        </div>
      )}

      {hasFunding && (
        <div className="r2-box">
          <div className="r2-box-h"><span className="r2-lbl">Funding</span></div>
          <div className="r2-box-b">
            <div className="r2-kv"><span className="k">Total raised</span><span className="v"><BlurredText blur={blurPremium}>{formatEur(venture.total_raised_eur)}</BlurredText></span></div>
            <div className="r2-kv"><span className="k">Last round</span><span className="v"><BlurredText blur={blurPremium}>{venture.last_round ?? "—"}</BlurredText></span></div>
            {investors.length > 0 && (
              <div className="r2-kv">
                <span className="k">Investors</span>
                <span className="v" style={{ textAlign: "right" }}>
                  <BlurredText blur={blurPremium}>{investors.map((i) => (i.is_lead ? `${i.name} (lead)` : i.name)).join(", ")}</BlurredText>
                </span>
              </div>
            )}
            {profileData?.est_next_raise && (
              <div className="r2-kv"><span className="k">Est. next raise</span><span className="v" style={{ color: "var(--clay-ink)" }}><BlurredText blur={blurPremium}>{profileData.est_next_raise}</BlurredText></span></div>
            )}
            {profileData?.fundraising_signal_summary && (
              <p className="r2-note"><BlurredText blur={blurPremium}>{profileData.fundraising_signal_summary}</BlurredText></p>
            )}
          </div>
        </div>
      )}

      {programs.length > 0 && (
        <div className="r2-box">
          <div className="r2-box-h"><span className="r2-lbl">Programs &amp; affiliations</span></div>
          <div className="r2-box-b">
            {programs.map((p) => (
              <div key={p.id} className="r2-related">
                <div className="r2-lbl" style={{ marginBottom: 0 }}>{PROGRAM_TYPE_LABELS[p.program_type] ?? p.program_type}</div>
                <div className="ttl"><BlurredText blur={blurPremium}>{p.program_name}</BlurredText></div>
                {(p.edition_label || p.year || p.membership_role) && (
                  <div className="r2-mono-sm" style={{ marginTop: 2 }}>
                    {/* The edition label usually contains the programme name, so it's gated too. */}
                    <BlurredText blur={blurPremium}>{[p.edition_label, p.year, p.membership_role].filter(Boolean).join(" · ")}</BlurredText>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="r2-box">
        <div className="r2-box-h"><span className="r2-lbl">On file</span></div>
        <div className="r2-box-b">
          {place && <div className="r2-kv"><span className="k">Headquarters</span><span className="v">{place}, {venture.country}</span></div>}
          {venture.first_seen_at && <div className="r2-kv"><span className="k">First seen</span><span className="v">{formatDate(venture.first_seen_at)}</span></div>}
          {sectorNames.length > 0 && <div className="r2-kv"><span className="k">Sector</span><span className="v">{sectorNames.join(", ")}</span></div>}
          <div className="r2-kv"><span className="k">Technical layer</span><span className="v">{tech.primary?.layer.label ?? "Not yet classified"}</span></div>
          {website && (
            blurPremium
              ? <div className="r2-kv"><span className="k">Website</span><span className="v"><BlurredText blur>{website}</BlurredText></span></div>
              : <div className="r2-kv"><span className="k">Website</span><a className="v" href={venture.website!} target="_blank" rel="noopener noreferrer">{website}</a></div>
          )}
          {venture.linkedin_url && !blurPremium && (
            <div className="r2-kv"><span className="k">LinkedIn</span><a className="v" href={venture.linkedin_url} target="_blank" rel="noopener noreferrer">View profile</a></div>
          )}
          {venture.email && (
            <div className="r2-kv"><span className="k">Email</span>{blurPremium ? <span className="v"><BlurredText blur>{venture.email}</BlurredText></span> : <a className="v" href={`mailto:${venture.email}`}>{venture.email}</a>}</div>
          )}
          {venture.phone && (
            <div className="r2-kv"><span className="k">Phone</span>{blurPremium ? <span className="v"><BlurredText blur>{venture.phone}</BlurredText></span> : <a className="v" href={`tel:${venture.phone}`}>{venture.phone}</a>}</div>
          )}
        </div>
      </div>
    </>
  )
}
