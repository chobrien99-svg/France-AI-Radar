// "Paste anything" on the Signal desk. Claude lists the finds in the pasted
// text, then each one goes to the queue it belongs in:
//   news about a Radar startup, with a link → drafted like a nightly find, into Admin › Signals
//   a company with a SIREN, new to the site → Admin › To vet (then the usual free check)
//   a company without a SIREN               → up to three government-directory matches to pick from
//   anything else                           → shown back to the editor, nothing stored
// Nothing is published; every draft still waits for approval.
import Anthropic from "@anthropic-ai/sdk"
import type { SupabaseClient } from "@supabase/supabase-js"
import { analyzeItem } from "@/lib/monitoring/analyze"
import { findPossibleDuplicate, isUsable, type CompanyContext } from "@/lib/monitoring/analysis"
import { mentions, normalizeText, searchTerms, type MatchTarget } from "@/lib/monitoring/match"
import { normalizeSiren, type FoundItem } from "@/lib/monitoring/parse"
import { vetLeads } from "@/lib/leads/vet"
import {
  MAX_PASTE_CHARS, PASTE_SCHEMA, PASTE_SYSTEM, parseDirectorySearch, sirensInText, validateFinds,
  type DirectoryMatch, type Find, type Outcome, type TriagedFind,
} from "@/lib/desk/paste"

type Row = Record<string, unknown>

// Sorting a pasted email well matters more than its cost (a few cents a paste),
// so the most capable model by default; DESK_MODEL switches it without a deploy.
const MODEL = process.env.DESK_MODEL || "claude-opus-5-6"
/** Claude drafts at most this many signals per paste; the rest are listed back. */
const MAX_DRAFTS = 12

let client: Anthropic | null = null

/** Claude's list of finds in the text. */
export async function extractFinds(text: string): Promise<{ finds: Find[] } | { error: string }> {
  client ??= new Anthropic({ timeout: 90_000, maxRetries: 2 })
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      // If Claude's safety checks decline a pasted text, the API retries on another model.
      fallbacks: "default",
      system: PASTE_SYSTEM,
      messages: [{ role: "user", content: `Today is ${new Date().toISOString().slice(0, 10)}. Here is the pasted text:\n\n<pasted>\n${text}\n</pasted>` }],
      output_config: { effort: "low", format: { type: "json_schema", schema: PASTE_SCHEMA } },
    })
    const stop = response.stop_reason as string
    if (stop === "refusal") return { error: "Claude declined to read this text" }
    if (stop === "max_tokens") return { error: "The text has too many finds for one go; paste it in two halves" }
    if (stop === "schema_enforcement_failed") return { error: "Claude's answer came back malformed; try again" }
    const block = response.content.find((b) => b.type === "text")
    if (!block || block.type !== "text") return { error: "Claude gave no answer" }
    return { finds: validateFinds(JSON.parse(block.text), text) }
  } catch (err) {
    if (err instanceof SyntaxError) return { error: "Claude's answer was not readable; try again" }
    if (err instanceof Anthropic.AuthenticationError) return { error: "ANTHROPIC_API_KEY is invalid" }
    if (err instanceof Anthropic.RateLimitError) return { error: "The Claude API is busy; try again in a minute" }
    if (err instanceof Anthropic.APIError) return { error: `Claude API error ${err.status ?? ""}: ${err.message.slice(0, 200)}` }
    return { error: err instanceof Error ? err.message : "Claude could not read the text" }
  }
}

/** Government directory search by name (free, no key). */
async function searchDirectory(name: string): Promise<DirectoryMatch[]> {
  const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?${new URLSearchParams({ q: name, per_page: "5" })}`, {
    headers: { Accept: "application/json", "User-Agent": "FranceAIRadarBot/1.0 (+https://www.franceairadar.com)" },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`company directory: HTTP ${res.status}`)
  return parseDirectorySearch(await res.json().catch(() => null))
}

type RadarOrg = { id: string; name: string; slug: string | null; website: string | null; description: string | null; target: MatchTarget }


async function loadRadar(svc: SupabaseClient) {
  const { data: links } = await svc.from("product_organizations")
    .select("organization_id, product_catalog!inner(slug)").eq("product_catalog.slug", "ai-radar")
  const ids = [...new Set(((links ?? []) as Row[]).map((r) => r.organization_id as string))]
  const none = ["00000000-0000-0000-0000-000000000000"]
  const [{ data: orgs }, { data: states }, { data: entities }] = await Promise.all([
    svc.from("organizations").select("id, name, slug, website, short_description, description").in("id", ids.length ? ids : none),
    svc.from("monitoring_state").select("organization_id, search_aliases, exclude_terms").in("organization_id", ids.length ? ids : none),
    // Every legal entity, Radar or Navigator-only: a company already in the database is not "new".
    svc.from("legal_entities").select("organization_id, siren"),
  ])
  const stateBy = new Map(((states ?? []) as Row[]).map((s) => [s.organization_id as string, s]))
  const radar: RadarOrg[] = ((orgs ?? []) as Row[]).map((o) => {
    const s = stateBy.get(o.id as string)
    return {
      id: o.id as string,
      name: o.name as string,
      slug: (o.slug as string | null) ?? null,
      website: (o.website as string | null) ?? null,
      description: (((o.short_description as string | null) || (o.description as string | null)) ?? "").slice(0, 800) || null,
      target: {
        name: o.name as string,
        aliases: (s?.search_aliases as string[] | undefined) ?? [],
        excludeTerms: (s?.exclude_terms as string[] | undefined) ?? [],
      },
    }
  })
  const orgBySiren = new Map<string, string>()
  for (const e of (entities ?? []) as Row[]) {
    const siren = normalizeSiren(e.siren as string | null)
    if (siren) orgBySiren.set(siren, e.organization_id as string)
  }
  return { radar, orgBySiren }
}

/** The Radar startup a find is about: by SIREN first, then by name (whole words, both ways). */
function matchOrg(f: Find, radar: RadarOrg[], orgBySiren: Map<string, string>): RadarOrg | null {
  if (f.siren) {
    const id = orgBySiren.get(f.siren)
    if (id) return radar.find((o) => o.id === id) ?? null
  }
  const name = normalizeText(f.name)
  return radar.find((o) => searchTerms(o.target).includes(name))
    ?? radar.find((o) => mentions(f.name, o.target))
    ?? null
}

async function draftSignal(svc: SupabaseClient, org: RadarOrg, f: Find, label: string, today: string): Promise<Outcome> {
  const url = f.url!
  const [{ data: queued }, { data: signalRows }] = await Promise.all([
    svc.from("signal_candidates").select("id").eq("organization_id", org.id).eq("source_url", url).limit(1),
    svc.from("signals").select("id, signal_type, signal_date, title, source_url").eq("organization_id", org.id)
      .order("signal_date", { ascending: false, nullsFirst: false }).limit(50),
  ])
  const signals = (signalRows ?? []) as { id: string; signal_type: string; signal_date: string | null; title: string; source_url: string | null }[]
  if ((queued ?? []).length || signals.some((s) => s.source_url === url)) return { status: "already_queued", organization: org.name }

  const item: FoundItem = {
    // Pasted items are stored as press finds: signal_candidates only accepts its
    // existing source types, and the label below shows where it really came from.
    source: "press_rss",
    url,
    title: f.headline,
    excerpt: f.summary || null,
    publishedAt: f.date ? `${f.date}T00:00:00Z` : null,
    sourceName: `Pasted: ${label}`,
  }
  const company: CompanyContext = {
    name: org.name,
    aliases: org.target.aliases,
    website: org.website,
    city: null,
    description: org.description,
    sectors: [],
    recentSignals: signals.slice(0, 10).map((s) => ({ signal_type: s.signal_type, signal_date: s.signal_date, title: s.title })),
  }
  const result = await analyzeItem(company, item, today)
  if ("error" in result) return { status: "error", reason: result.error }
  const a = result.analysis
  const usable = isUsable(a)
  const { data, error } = await svc.from("signal_candidates").insert({
    status: usable ? "pending" : "dismissed",
    organization_id: org.id,
    source: item.source,
    source_url: url,
    source_name: item.sourceName,
    source_published_at: item.publishedAt,
    raw_title: item.title,
    raw_excerpt: item.excerpt,
    signal_type: a.signal_type,
    title: a.title,
    description: a.description || null,
    signal_date: a.signal_date,
    strength: a.strength,
    funding_amount_eur: a.signal_type === "fundraising" ? a.funding_amount_eur : null,
    funding_stage: a.signal_type === "fundraising" ? a.funding_stage : null,
    investors: a.signal_type === "fundraising" ? a.investors : null,
    confidence: a.confidence,
    ai_reasoning: a.reasoning || null,
    possible_duplicate_signal_id: findPossibleDuplicate(a, signals),
  }).select("id").single()
  if (error) return error.code === "23505" ? { status: "already_queued", organization: org.name } : { status: "error", reason: error.message }
  return usable
    ? { status: "queued_signal", organization: org.name, candidateId: data.id as string }
    : { status: "dismissed_signal", organization: org.name, reason: a.reasoning || "Claude judged it not about this startup" }
}

export type TriageResult = { finds: TriagedFind[]; error?: string }

export async function triagePaste(
  svc: SupabaseClient,
  rawText: string,
  label: string,
  deadline: number,
): Promise<TriageResult> {
  const text = rawText.slice(0, MAX_PASTE_CHARS)
  const extracted = await extractFinds(text)
  if ("error" in extracted) return { finds: [], error: extracted.error }
  const finds = extracted.finds

  // Safety net: a SIREN in the text that Claude didn't attach to any find.
  const seen = new Set(finds.map((f) => f.siren).filter(Boolean))
  for (const siren of sirensInText(text)) {
    if (!seen.has(siren)) finds.push({ kind: "company", name: siren, siren, url: null, headline: `Company ${siren}`, summary: "", date: null, ai_related: false })
  }

  const { radar, orgBySiren } = await loadRadar(svc)
  const today = new Date().toISOString().slice(0, 10)
  const out: TriagedFind[] = []
  const newLeads: string[] = []
  let drafts = 0

  for (const f of finds) {
    let outcome: Outcome
    try {
      const org = f.kind === "person" ? null : matchOrg(f, radar, orgBySiren)
      if (f.kind === "person") {
        outcome = { status: "noted", reason: "Possible founder without a company. Look them up in Candidates; people can't be added from the desk yet." }
      } else if (org && f.kind === "news" && f.url) {
        if (drafts >= MAX_DRAFTS || Date.now() > deadline) outcome = { status: "noted", reason: "Not drafted: too many finds in one paste. Paste this part again." }
        else {
          drafts++
          outcome = await draftSignal(svc, org, f, label, today)
        }
      } else if (org) {
        outcome = f.kind === "news"
          ? { status: "noted", reason: `About ${org.name}, already on the Radar, but the text gives no link, so it can't be queued. Add it on the startup's page if it matters.` }
          : { status: "on_radar", organization: org.name, slug: org.slug }
      } else if (f.siren && orgBySiren.has(f.siren)) {
        outcome = { status: "noted", reason: "Already in the database (not on the Radar)." }
      } else if (f.siren) {
        const { data, error } = await svc.from("company_leads")
          .upsert({ siren: f.siren, name: f.name !== f.siren ? f.name : null, list_name: `Pasted: ${label}` }, { onConflict: "siren", ignoreDuplicates: true })
          .select("siren")
        if (error) outcome = { status: "error", reason: error.message }
        else if ((data ?? []).length) {
          newLeads.push(f.siren)
          outcome = { status: "added_to_vet", siren: f.siren }
        } else outcome = { status: "already_on_vet", siren: f.siren }
      } else if (Date.now() < deadline) {
        const matches = await searchDirectory(f.name)
        outcome = matches.length
          ? { status: "matches", matches: matches.filter((m) => !orgBySiren.has(m.siren)) }
          : { status: "noted", reason: "No company of that name in the government directory yet (very new companies take a few days)." }
      } else {
        outcome = { status: "noted", reason: "Not looked up: out of time. Paste this part again." }
      }
    } catch (err) {
      outcome = { status: "error", reason: err instanceof Error ? err.message : "failed" }
    }
    out.push({ ...f, outcome })
  }

  // The usual free first check (directory facts and score) for companies just added.
  if (newLeads.length && Date.now() < deadline) await vetLeads(svc, { deadline, sirens: newLeads }).catch(() => null)
  return { finds: out }
}
