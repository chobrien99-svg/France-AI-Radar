import Link from "next/link"
import { BlurredText } from "@/components/blurred-gate"
import { Icon } from "@/components/radar/icons"
import { Monogram } from "@/components/radar/monogram"
import { StrengthMeter } from "@/components/radar/strength-meter"
import { FirstCallSection } from "@/components/radar/first-call"
import { formatDate, formatEur, founderTags, signalColor, signalLabel } from "@/lib/radar"
import { signalRelevance } from "@/lib/signal-strength"
import type { TechnicalProfile, TermLink } from "@/lib/technical-profile"
import { CLAIMS, FACETS, MATURITIES, POSITIONINGS, PRODUCT_ROLES, familyLabel, labelFor } from "@/lib/taxonomy"
import type { OrganizationProfile, Venture } from "@/lib/types"

// Briefing sections shared by startup profiles (/startup/[slug]) and the
// public sample (/sample-brief). Gating is decided by the caller through
// blurPremium / blurNames; blurred values never reach the browser.

// ------------------------------------------------------------------
// Types
// ------------------------------------------------------------------

export type Signal = {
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

export type FounderLocal = {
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

export type ProgramLink = {
  id: string
  program_name: string
  program_type: string
  edition_label: string | null
  year: number | null
  membership_role: string | null
}

export type BodyProps = {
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

export function MainColumn({ signals, profileData, tech, blurPremium, isAuthenticated }: BodyProps) {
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

export function TechnicalSection({ tech, profileData, blurPremium }: { tech: TechnicalProfile; profileData: OrganizationProfile | null; blurPremium: boolean }) {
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

export function Rail({ venture, founders, programs, investors, profileData, tech, blurPremium, blurNames, sectorNames, place, hideContact = false }: BodyProps & { sectorNames: string[]; place: string; /** Public sample: never show email or phone */ hideContact?: boolean }) {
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
          {venture.email && !hideContact && (
            <div className="r2-kv"><span className="k">Email</span>{blurPremium ? <span className="v"><BlurredText blur>{venture.email}</BlurredText></span> : <a className="v" href={`mailto:${venture.email}`}>{venture.email}</a>}</div>
          )}
          {venture.phone && !hideContact && (
            <div className="r2-kv"><span className="k">Phone</span>{blurPremium ? <span className="v"><BlurredText blur>{venture.phone}</BlurredText></span> : <a className="v" href={`tel:${venture.phone}`}>{venture.phone}</a>}</div>
          )}
        </div>
      </div>
    </>
  )
}
