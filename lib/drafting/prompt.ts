// Profile drafting inside the Radar: the editor gives a SIREN, links, notes
// and documents; the site gathers the register record and filed documents,
// sends everything to Claude with the startup template as instructions, and
// puts the reply into Admin › Startups › Import, where the editor checks it
// and creates the startup as a Draft. Nothing is ever published by this step.
//
// This file holds the pure parts (prompt text, input cleaning, cost), so they
// can be tested without network access.

/** What the editor typed or a link from the signal desk pre-filled. */
export type DraftRequest = {
  siren: string | null
  name: string | null
  urls: string[]
  notes: string | null
  /** Storage paths of PDFs the editor uploaded for this draft. */
  uploads: string[]
  candidateId: string | null
}

/** Facts the site gathered itself before asking Claude. */
export type GatheredContext = {
  /** Short text summary of the INPI company record. */
  registry: string | null
  /** The To vet entry's web research, when the company is in that queue. */
  lead: string | null
  /** The early-detection candidate (Founders to watch etc.), when given. */
  candidate: string | null
  /** Names of the PDF documents attached, in order. */
  documents: string[]
}

export const MAX_URLS = 8
export const MAX_UPLOADS = 8
const MAX_NOTES = 20_000

/** Nine digits, spaces and dots allowed in the input. */
export function cleanSiren(v: unknown): string | null {
  if (typeof v !== "string") return null
  const digits = v.replace(/[\s.]/g, "")
  return /^\d{9}$/.test(digits) ? digits : null
}

/** Keeps http(s) links only, without duplicates. */
export function cleanUrls(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\s+/) : []
  const out: string[] = []
  for (const r of raw) {
    if (typeof r !== "string") continue
    try {
      const u = new URL(r.trim())
      if ((u.protocol === "https:" || u.protocol === "http:") && !out.includes(u.toString())) out.push(u.toString())
    } catch {
      // not a link
    }
  }
  return out.slice(0, MAX_URLS)
}

/** Upload paths are only ever ones this site handed out (drafts/<uuid>/<file>.pdf). */
export function cleanUploads(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((p): p is string => typeof p === "string" && /^drafts\/[0-9a-f-]{36}\/[\w.-]{1,120}\.pdf$/i.test(p))
    .slice(0, MAX_UPLOADS)
}

export function parseDraftRequest(body: unknown): DraftRequest {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null)
  return {
    siren: cleanSiren(b.siren),
    name: text(b.name, 200),
    urls: cleanUrls(b.urls),
    notes: text(b.notes, MAX_NOTES),
    uploads: cleanUploads(b.uploads),
    candidateId: typeof b.candidateId === "string" && /^[0-9a-f-]{36}$/i.test(b.candidateId) ? b.candidateId : null,
  }
}

/** True when there is something to draft from. */
export function hasMaterial(r: DraftRequest): boolean {
  return Boolean(r.siren || r.urls.length || r.notes || r.uploads.length || r.candidateId)
}

/** A PDF in a URL path is sent as a document; other links are opened by Claude. */
export function isPdfUrl(url: string): boolean {
  try {
    return /\.pdf$/i.test(new URL(url).pathname)
  } catch {
    return false
  }
}

// The template was written for a chat in a Claude Project, where Claude
// writes sections A–R as prose and then the JSON block. Here the editor
// reviews in the import preview instead, so the readable sections are
// skipped: it halves the length of the answer (and its cost and wait).
export const AUTOMATED_RUN_INSTRUCTIONS = `This request comes from the France AI Radar site, not from a chat. The editor gathered the material below and will review your draft in the site's import preview before anything is saved; the startup is created as a Draft and never published by this step.

Follow the template's evidence and writing rules exactly. Differences from a chat:
- Do not write sections A to Q as prose. Their values go only in the import block.
- Write, in this order: a short list "Documents read" (each document or link, and anything you could not open), then section R (review sections), then section S (the import block, a single \`\`\`json block). Nothing after the import block.
- In section R, add "Sources by field": one line per non-Unknown value in the import block that is not obvious from the register, naming the document and page or the link it came from.
- The register summary and the To vet research below were gathered by the site from the INPI register and earlier web research. Treat the register as an official registry extract; treat the web research as Reported at best.
- You may open only the links listed below (web fetch). Do not search the web and do not open other pages.
- If the material is too thin to identify the company with confidence, say so in section R and still return an import block with what is supported.`

/** The text part of the request: what was gathered, then the editor's links and notes. */
export function buildRequestText(r: DraftRequest, ctx: GatheredContext, webLinks: string[]): string {
  const parts = [AUTOMATED_RUN_INSTRUCTIONS, "", "## Material for this draft"]
  if (r.name) parts.push(`Company name given by the editor: ${r.name}`)
  if (r.siren) parts.push(`SIREN given by the editor: ${r.siren}`)
  parts.push(
    ctx.documents.length
      ? `Attached PDF documents (in order): ${ctx.documents.map((d, i) => `${i + 1}. ${d}`).join("; ")}`
      : "No PDF documents are attached.",
  )
  if (ctx.registry) parts.push("", "### INPI register record (gathered by the site)", ctx.registry)
  if (ctx.lead) parts.push("", "### To vet queue: earlier web research (gathered by the site)", ctx.lead)
  if (ctx.candidate) parts.push("", "### Early-detection candidate (gathered by the site)", ctx.candidate)
  if (webLinks.length) parts.push("", "### Links to open", ...webLinks.map((u) => `- ${u}`))
  if (r.notes) parts.push("", "### Editor's notes and pasted text", r.notes)
  return parts.join("\n")
}

// ------------------------------------------------------------------
// Cost, in US dollars, from the API's usage numbers
// ------------------------------------------------------------------

/** $ per million tokens: [input, output]. Unknown models are priced as Opus. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-6": [4, 20],
  "claude-opus-5-5": [4, 20],
  "claude-opus-5": [5, 25],
  "claude-opus-4-8": [5, 25],
  "claude-sonnet-5-6": [2, 10],
  "claude-sonnet-5-5": [2, 10],
  "claude-sonnet-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
}

export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

/** Cache writes with a one-hour lifetime cost 2× input; reads cost 0.1×. */
export function costUsd(model: string, u: Usage): number {
  const [inp, out] = PRICES[model] ?? PRICES["claude-opus-5-6"]
  const tokens =
    u.input_tokens * inp +
    (u.cache_creation_input_tokens ?? 0) * inp * 2 +
    (u.cache_read_input_tokens ?? 0) * inp * 0.1 +
    u.output_tokens * out
  return Math.round((tokens / 1_000_000) * 1000) / 1000
}

/** Adds up the usage of several requests (a paused turn is resumed). */
export function addUsage(a: Usage, b: Usage): Usage {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cache_creation_input_tokens: (a.cache_creation_input_tokens ?? 0) + (b.cache_creation_input_tokens ?? 0),
    cache_read_input_tokens: (a.cache_read_input_tokens ?? 0) + (b.cache_read_input_tokens ?? 0),
  }
}

// ------------------------------------------------------------------
// Short text summaries of what the site gathered
// ------------------------------------------------------------------

const o = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => o(x)) as Record<string, unknown>[] : [])
const s = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null)

/**
 * The parts of an INPI company record a profile needs: name, form, dates,
 * capital, address, activity, officers. The full record is very long and
 * mostly codes, so it is summarised rather than sent whole.
 */
export function summarizeInpiRecord(record: unknown): string | null {
  const r = o(record)
  if (!r) return null
  const content = o(o(r.formality)?.content) ?? {}
  const pm = o(content.personneMorale) ?? {}
  const ident = o(pm.identite) ?? {}
  const ent = o(ident.entreprise) ?? {}
  const desc = o(ident.description) ?? {}
  const addr = o(o(pm.adresseEntreprise)?.adresse) ?? {}
  const lines: string[] = []
  const add = (label: string, v: unknown) => {
    const t = s(v)
    if (t) lines.push(`${label}: ${t}`)
  }
  add("SIREN", r.siren ?? ent.siren)
  add("Legal name (dénomination)", ent.denomination)
  add("Legal form code (formeJuridique)", ent.formeJuridique)
  add("Registered on (dateImmat)", ent.dateImmat)
  add("Activity start (dateDebutActiv)", ent.dateDebutActiv)
  add("Share capital (montantCapital, EUR)", desc.montantCapital)
  add("Object (objet)", desc.objet)
  add("NAF/APE code", ent.codeApe)
  const street = [s(addr.numVoie), s(addr.typeVoie), s(addr.voie)].filter(Boolean).join(" ")
  const where = [street, s(addr.codePostal), s(addr.commune)].filter(Boolean).join(", ")
  if (where) lines.push(`Registered address: ${where}`)
  for (const e of arr(o(pm.etablissementPrincipal)?.activites)) {
    add("Main activity", e.descriptionDetaillee)
  }
  const officers = arr(o(pm.composition)?.pouvoirs).map((p) => {
    const person = o(o(p.individu)?.descriptionPersonne)
    const company = o(p.entreprise)
    const first = Array.isArray(person?.prenoms) ? (person.prenoms as unknown[]).map(s).filter(Boolean).join(" ") : s(person?.prenoms)
    const who = person ? [first, s(person.nom)].filter(Boolean).join(" ") : s(company?.denomination)
    return who ? `${who} (role code ${s(p.roleEntreprise) ?? "?"}${p.dateDebut ? `, since ${s(p.dateDebut)}` : ""})` : null
  }).filter(Boolean)
  if (officers.length) lines.push(`Officers (30 = Gérant, 73 = Président, 53 = Directeur général, 56 = DG délégué): ${officers.join("; ")}`)
  const cess = o(pm.detailCessationEntreprise)
  if (cess) add("Closed / struck off", cess.dateRadiation ?? cess.dateCessationTotaleActivite)
  if (!lines.length) return null
  lines.push(`Public register page: https://data.inpi.fr/entreprises/${s(r.siren) ?? ""}`)
  return lines.join("\n")
}

/** A filed document worth reading for a profile: public, not deleted, not annual accounts. */
export type ActeRef = { id: string; filed: string; label: string }

export function pickActes(attachments: unknown, max = 3): ActeRef[] {
  const refs: ActeRef[] = []
  for (const a of arr(o(attachments)?.actes)) {
    if (a.deleted === true) continue
    if (a.confidentiality !== undefined && a.confidentiality !== "Public") continue
    const id = s(a.id)
    const filed = s(a.dateDepot)?.slice(0, 10)
    if (!id || !filed) continue
    const types = [...new Set(arr(a.typeRdd).map((k) => s(k.typeActe)).filter((t): t is string => Boolean(t)))]
    if (types.length && types.every((t) => /comptes annuels/i.test(t))) continue
    refs.push({ id, filed, label: types.join(", ") || s(a.nomDocument) || "Acte" })
  }
  // Statutes first (they name founders, capital and object), then the newest.
  const score = (r: ActeRef) => (/statuts/i.test(r.label) ? 1 : 0)
  return refs.sort((a, b) => score(b) - score(a) || b.filed.localeCompare(a.filed)).slice(0, max)
}

/** Earlier web research stored on a To vet entry (company_leads.research). */
export function summarizeLead(lead: { name?: unknown; research?: unknown } | null): string | null {
  const res = o(lead?.research)
  if (!lead || !res) return null
  const lines = [
    s(lead.name) && `Name in the queue: ${s(lead.name)}`,
    s(res.verdict) && `Verdict: ${s(res.verdict)} (confidence ${s(res.confidence) ?? "?"})`,
    s(res.summary) && `Summary: ${s(res.summary)}`,
    s(res.brand) && `Trading name: ${s(res.brand)}`,
    s(res.website) && `Website: ${s(res.website)}`,
    Array.isArray(res.founders) && res.founders.length ? `Founders: ${(res.founders as unknown[]).map(s).filter(Boolean).join("; ")}` : null,
    ...arr(res.profiles).map((p) => s(p.url) && `Profile: ${s(p.label) ?? ""} ${s(p.url)}`),
    ...arr(res.links).map((p) => s(p.url) && `Link: ${s(p.title) ?? ""} ${s(p.url)}`),
  ].filter(Boolean)
  return lines.length ? lines.join("\n") : null
}
