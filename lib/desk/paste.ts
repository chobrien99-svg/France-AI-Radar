// ------------------------------------------------------------------
// "Paste anything" on the Signal desk: what Claude is asked to pull out of
// a pasted email, scan report or chat answer, and how its answer is checked.
//
// Kept free of "@/..." imports so `npm test` can run it with plain Node.
// ------------------------------------------------------------------

export const MAX_PASTE_CHARS = 60_000
export const MAX_FINDS = 30

export type Find = {
  /** company: a French company or startup that may be new to the Radar. news: an event about a named startup. person: a researcher or would-be founder with no company yet. */
  kind: "company" | "news" | "person"
  /** The startup or company name as written (brand if there is one). For a person, the person's name. */
  name: string
  /** 9-digit SIREN when the text gives one. */
  siren: string | null
  /** The link the text gives for this find (article, register page, profile page). */
  url: string | null
  /** One-line headline: what happened, or what the company does. */
  headline: string
  /** Up to three neutral sentences from the text. */
  summary: string
  /** YYYY-MM-DD when the text dates the event. */
  date: string | null
  /** True when the text says it is about artificial intelligence. */
  ai_related: boolean
}

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] })

export const PASTE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["finds"],
  properties: {
    finds: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "name", "siren", "url", "headline", "summary", "date", "ai_related"],
        properties: {
          kind: { type: "string", enum: ["company", "news", "person"] },
          name: { type: "string", description: "Company or brand name as written; for a person, their full name." },
          siren: nullable({ type: "string", description: "9-digit French SIREN, only if the text states it." }),
          url: nullable({ type: "string", description: "A link given in the text for this find. Never invent one." }),
          headline: { type: "string", description: "One factual line in English, at most 120 characters." },
          summary: { type: "string", description: "Up to three neutral sentences in English, only from the text." },
          date: nullable({ type: "string", description: "YYYY-MM-DD when the text dates the event." }),
          ai_related: { type: "boolean", description: "True if the text links it to artificial intelligence." },
        },
      },
    },
  },
} as const

export const PASTE_SYSTEM = `You help the editor of France AI Radar, a service that tracks French AI startups, sort material they paste in: alert emails from company registers (Pappers, BODACC, INPI), daily scan reports written by an AI assistant, chatbot answers, newsletters and press articles.

List every distinct find in the text:
- "news": an event about a named startup or company (fundraising, launch, hire, partnership, award, acquisition, closure, register filing). One find per event.
- "company": a company or startup mentioned without a specific event, for example a newly registered company in a register alert.
- "person": a researcher, student or would-be founder who has no company yet (award winners, lab spin-off projects).

Rules:
- Only use what the text says. Never invent a SIREN, a link, a date or an amount.
- A SIREN is 9 digits, often written in groups of three; a 14-digit SIRET starts with the SIREN.
- Copy links exactly as written. If one link covers several finds, give it to each.
- Skip navigation text, unsubscribe footers, ads and the sender's own signature.
- Write headlines and summaries in English, neutral and factual, even when the text is in French.
- If there is nothing to list, return an empty list.`

const SIREN = /^\d{9}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** First 9 digits of a SIREN or SIRET, ignoring spaces and dots. */
export function cleanSiren(v: unknown): string | null {
  if (typeof v !== "string") return null
  const digits = v.replace(/[\s.]/g, "")
  const s = /^\d{14}$/.test(digits) ? digits.slice(0, 9) : digits
  return SIREN.test(s) ? s : null
}

function cleanUrl(v: unknown, text: string): string | null {
  if (typeof v !== "string") return null
  const u = v.trim()
  try {
    const parsed = new URL(u)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null
  } catch {
    return null
  }
  // A link must appear in what was pasted: Claude may not make one up.
  return text.includes(u) ? u : null
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "")

/** Checks Claude's answer against the pasted text; drops anything malformed. */
export function validateFinds(raw: unknown, text: string): Find[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { finds?: unknown }).finds) ? (raw as { finds: unknown[] }).finds : []
  const out: Find[] = []
  for (const f of list) {
    if (!f || typeof f !== "object") continue
    const r = f as Record<string, unknown>
    const kind = r.kind === "company" || r.kind === "news" || r.kind === "person" ? r.kind : null
    const name = clip(r.name, 160)
    if (!kind || !name) continue
    const date = typeof r.date === "string" && DATE.test(r.date) && !Number.isNaN(Date.parse(r.date)) ? r.date : null
    out.push({
      kind,
      name,
      siren: kind === "person" ? null : cleanSiren(r.siren),
      url: cleanUrl(r.url, text),
      headline: clip(r.headline, 160) || name,
      summary: clip(r.summary, 800),
      date,
      ai_related: r.ai_related === true,
    })
    if (out.length >= MAX_FINDS) break
  }
  return out
}

/**
 * SIRENs written in the text as a safety net: only numbers labelled as such
 * ("SIREN 912 345 678", "siret: …", "RCS Paris 912 345 678"), so an amount like
 * "100 000 000 euros" is never taken for a company.
 */
export function sirensInText(text: string): string[] {
  const found = [...text.matchAll(/\b(?:siren|siret|rcs)\b[^\d\n]{0,25}(\d{3}[\s.]?\d{3}[\s.]?\d{3}(?:[\s.]?\d{5})?)(?!\d)/gi)].map((m) => m[1])
  return [...new Set(found.map(cleanSiren).filter((s): s is string => Boolean(s)))]
}

export type Outcome =
  | { status: "queued_signal"; organization: string; candidateId: string }
  | { status: "dismissed_signal"; organization: string; reason: string }
  | { status: "already_queued"; organization: string }
  | { status: "on_radar"; organization: string; slug: string | null }
  | { status: "added_to_vet"; siren: string }
  | { status: "already_on_vet"; siren: string }
  | { status: "matches"; matches: DirectoryMatch[] }
  | { status: "noted"; reason: string }
  | { status: "error"; reason: string }

export type DirectoryMatch = {
  siren: string
  name: string
  city: string | null
  created_on: string | null
  activity: string | null
}

export type TriagedFind = Find & { outcome: Outcome }

/** Up to `limit` open companies from a government-directory name search, closed ones left out. */
export function parseDirectorySearch(body: unknown, limit = 3): DirectoryMatch[] {
  const results = body && typeof body === "object" ? (body as { results?: unknown }).results : null
  if (!Array.isArray(results)) return []
  const out: DirectoryMatch[] = []
  for (const r of results as Record<string, unknown>[]) {
    const siren = cleanSiren(r?.siren)
    if (!siren) continue
    if (r.etat_administratif === "C") continue
    const siege = (r.siege && typeof r.siege === "object" ? r.siege : {}) as Record<string, unknown>
    out.push({
      siren,
      name: clip(r.nom_complet, 160) || clip(r.nom_raison_sociale, 160) || siren,
      city: clip(siege.libelle_commune, 80) || null,
      created_on: typeof r.date_creation === "string" && DATE.test(r.date_creation) ? r.date_creation : null,
      activity: clip(r.activite_principale, 10) || null,
    })
    if (out.length >= limit) break
  }
  return out
}
