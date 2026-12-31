// New companies whose registered activity mentions AI, from BODACC creation
// notices (Bulletin officiel des annonces civiles et commerciales, published by
// DILA, open data via Opendatasoft). Every company registered in France gets a
// creation notice within days, with its declared activity: the earliest
// public trace of a new AI startup, before any press.
// Licence Ouverte 2.0. Published every working day.
//
// Only companies are kept: a notice about a sole trader names a private person
// and is skipped.
import { clean, compact, siren } from "@/lib/connectors/ods"
import type { CandidateDraft, FetchLike, NormalizedItem, SourceAdapter, SubjectDraft } from "@/lib/connectors/types"

export const BODACC_RECORDS =
  "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records"

/** Phrases searched in the notices (BODACC full-text search ignores accents and case). */
export const AI_PHRASES = [
  "intelligence artificielle", "artificial intelligence", "IA générative", "generative AI",
  "apprentissage automatique", "machine learning", "deep learning", "apprentissage profond",
  "réseaux de neurones", "vision par ordinateur", "computer vision", "traitement automatique du langage",
  "modèles de langage", "large language model", "agents IA", "agents conversationnels",
]

/** First read goes back this far; after that, a few days before the last read. */
const FIRST_READ_DAYS = 45
const OVERLAP_DAYS = 4
const PAGE = 100
const MAX_PAGES = 30

type Cursor = { since?: string; lastSeen?: string } | null

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

function parseJson(v: unknown): unknown {
  if (v && typeof v === "object") return v
  if (typeof v !== "string" || !v.trim()) return null
  try { return JSON.parse(v) } catch { return null }
}

/** All string values under a key name anywhere in a JSON field. */
function valuesOf(v: unknown, key: string): string[] {
  const out: string[] = []
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk)
    else if (x && typeof x === "object") {
      for (const [k, val] of Object.entries(x)) {
        if (k === key && (typeof val === "string" || typeof val === "number")) out.push(String(val))
        else walk(val)
      }
    }
  }
  walk(parseJson(v))
  return out.map(clean).filter(Boolean)
}

/** The ODSQL filter: creation notices since `since` that mention an AI phrase. */
export function creationQuery(since: string): string {
  const phrases = AI_PHRASES.map((p) => `"${p.replace(/"/g, "")}"`).join(" OR ")
  return `familleavis="creation" AND dateparution>=date'${since}' AND (${phrases})`
}

/** A notice about a company (personne morale), not a sole trader. */
export function isCompanyNotice(raw: Record<string, string>): boolean {
  const people = parseJson(raw.listepersonnes)
  const types = valuesOf(people, "typePersonne").map((t) => t.toLowerCase())
  if (types.length) return types.includes("pm")
  // Older notices have no type: a company has a "denomination", a person a first name.
  return valuesOf(people, "denomination").length > 0 && valuesOf(people, "prenom").length === 0
}

/**
 * Most AI creations are consultancies and trainers rather than product
 * startups. They are kept (some become startups) but flagged so a reviewer can
 * skip them quickly.
 */
export function looksLikeServices(activity: string): boolean {
  const a = activity.toLowerCase()
  const services = /\b(conseil|consulting|formation|accompagnement|coaching|audit|prestations? de services?)\b/.test(a)
  const product = /\b(édition|editeur|éditeur|logiciel|plateforme|saas|application|développement de (solutions|produits))\b/.test(a)
  return services && !product
}

export const bodaccCreationsAdapter: SourceAdapter = {
  slug: "bodacc-ai-creations",
  // Published every working day: read every night.
  checkEveryDays: 1,

  async fetchItems(fetchImpl: FetchLike, cursor: unknown) {
    const c = (cursor ?? null) as Cursor
    const now = new Date()
    const since = c?.lastSeen
      ? isoDay(new Date(Date.parse(c.lastSeen) - OVERLAP_DAYS * 86_400_000))
      : isoDay(new Date(now.getTime() - FIRST_READ_DAYS * 86_400_000))
    const where = creationQuery(since)
    const rows: Record<string, string>[] = []
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({ where, order_by: "dateparution asc", limit: String(PAGE), offset: String(page * PAGE) })
      const res = await fetchImpl(`${BODACC_RECORDS}?${params}`, { headers: { Accept: "application/json" } })
      if (!res.ok) throw new Error(`BODACC answered ${res.status}`)
      const body = (await res.json()) as { results?: Record<string, unknown>[]; total_count?: number }
      if (!Array.isArray(body.results)) throw new Error("BODACC: unexpected reply (no results list)")
      for (const r of body.results) {
        rows.push(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? "" : typeof v === "string" ? v : JSON.stringify(v)])))
      }
      if (body.results.length < PAGE) break
    }
    const companies = rows.filter(isCompanyNotice)
    const lastSeen = rows.map((r) => r.dateparution).filter(Boolean).sort().pop() ?? c?.lastSeen ?? null
    return { items: companies, cursor: { since, lastSeen, notices: rows.length, companies: companies.length } }
  },

  normalize(raw) {
    const id = clean(raw.id)
    const name = clean(raw.commercant) || valuesOf(raw.listepersonnes, "denomination")[0] || ""
    if (!id || !name) throw new Error("missing notice id or company name")
    const activity = valuesOf(raw.listeetablissements, "activite").join(" · ")
    const sirenNo = siren(clean(raw.registre).split(/[,\[\]"]/).map((x) => x.trim()).find((x) => /^\d[\d ]{8,}$/.test(x)))
      ?? siren(valuesOf(raw.listepersonnes, "numeroImmatriculation")[0])
    const payload = compact({
      id,
      company: name,
      siren: sirenNo,
      published: clean(raw.dateparution),
      activity,
      legal_form: valuesOf(raw.listepersonnes, "formeJuridique")[0],
      capital: valuesOf(raw.listepersonnes, "montantCapital")[0] ?? valuesOf(raw.listepersonnes, "capital")[0],
      city: clean(raw.ville),
      postcode: clean(raw.cp),
      department: clean(raw.numerodepartement),
      court: clean(raw.tribunal),
      started: valuesOf(raw.acte, "dateCommencementActivite")[0],
      registered: valuesOf(raw.acte, "dateImmatriculation")[0],
      notice_url: clean(raw.url_complete),
    })
    const date = /^\d{4}-\d{2}-\d{2}/.test(payload.published ?? "") ? payload.published!.slice(0, 10) : null
    return {
      externalId: id,
      url: payload.notice_url || `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${encodeURIComponent(id)}`,
      title: `${name} (new company, BODACC ${date ?? ""})`.replace(/ \)$/, ")"),
      payload,
      eventDate: date,
      editionYear: date ? Number(date.slice(0, 4)) : null,
      publishedAt: date ? `${date}T00:00:00Z` : null,
    }
  },

  toCandidate(item: NormalizedItem): CandidateDraft {
    const p = item.payload as Record<string, string | undefined>
    const subjects: SubjectDraft[] = [{
      role: "company",
      name: p.company!,
      affiliation: [p.city, p.postcode].filter(Boolean).join(" ") || null,
      identifiers: compact({ siren: p.siren }),
    }]
    return {
      sourceKey: `bodacc-ai-creations:${item.externalId}`,
      kind: "company",
      title: p.company!,
      summary: p.activity ?? null,
      relevanceText: [p.company, p.activity].filter(Boolean).join("\n"),
      whySurfaced: `New company registered${p.registered ? ` on ${p.registered}` : ""}, creation notice published in BODACC on ${p.published ?? "?"}${p.city ? ` (${p.city})` : ""}${p.legal_form ? `, ${p.legal_form}` : ""}${p.siren ? `, SIREN ${p.siren}` : ""}. Declared activity mentions AI${looksLikeServices(p.activity ?? "") ? " (reads like consulting or training, not a product)" : ""}.${p.capital ? ` Share capital €${p.capital}.` : ""}`,
      evidenceFamily: `bodacc-ai-creations:${p.siren ?? item.externalId}`,
      evidenceConfidence: 0.95,   // official legal notice
      firstEvidenceDate: p.registered && /^\d{4}-\d{2}-\d{2}$/.test(p.registered) ? p.registered : item.eventDate,
      project: {
        name: p.company!,
        summary: p.activity ?? null,
        sector: null,
        commercializationStatus: "incorporated",
      },
      award: null,
      subjects,
    }
  },
}
