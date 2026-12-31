// ------------------------------------------------------------------
// Signal desk: one list of everything waiting for an editor, built from
// the three existing review queues. Nothing here writes to the database;
// each item links to the page where it is approved, edited or dropped.
//
//   signal   → signal_candidates (status pending): news about a Radar startup
//   company  → company_leads (status new): a newly found company to vet
//   person   → detection_candidates (state new / under_review): a possible founder
//
// Kept free of "@/..." imports so `npm test` can run it with plain Node.
// ------------------------------------------------------------------

export type DeskKind = "signal" | "company" | "person"

export type DeskItem = {
  key: string
  kind: DeskKind
  /** The id the item has in its own table (SIREN for companies). */
  id: string
  title: string
  /** One line under the title: the startup, the company facts, the reason it surfaced. */
  detail: string | null
  /** Where it came from, e.g. "Google News", "Pappers alert", "i-PhD". */
  source: string
  /** When it was found (ISO). */
  at: string
  /** 0–100: how promising it looks, from each queue's own score. Null when unknown. */
  priority: number | null
  /** Short labels such as "Possible duplicate" or "Newly registered". */
  badges: string[]
  /** Where the editor acts on it. */
  href: string
  /** The original article or record, when there is one. */
  sourceUrl: string | null
  /** Prefills "Draft from documents" on the import page (companies and people). */
  draftHref: string | null
}

type Row = Record<string, unknown>

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)

const SIGNAL_SOURCE_LABEL: Record<string, string> = {
  bodacc: "BODACC",
  press_rss: "Tech press",
  google_news: "Google News",
  pappers: "Pappers",
  inpi: "INPI",
}

/** The import page's "Draft from documents" box reads these (agreed with the PDF-drafting work). */
export function draftHref(p: { siren?: string | null; name?: string | null; candidate?: string | null; urls?: (string | null)[] }): string {
  const q = new URLSearchParams()
  if (p.siren) q.set("siren", p.siren)
  if (p.name) q.set("name", p.name)
  if (p.candidate) q.set("candidate", p.candidate)
  for (const u of p.urls ?? []) if (u) q.append("url", u)
  return `/admin/startups/import?${q.toString()}`
}

/** A pending draft from the nightly check (Admin › Signals). */
export function signalItem(r: Row): DeskItem {
  const org = one(r.organizations as Row | Row[] | null)
  const orgName = str(org?.name) ?? "Unknown startup"
  const confidence = num(r.confidence)
  const strength = num(r.strength)
  const badges: string[] = []
  if (r.possible_duplicate_signal_id) badges.push("Possible duplicate")
  if (str(r.signal_type) === "fundraising") badges.push("Funding")
  // Claude's confidence, nudged by how strong a signal it thinks this is (1–5).
  const priority = confidence === null ? null : Math.round(Math.min(100, confidence * 80 + (strength ?? 0) * 4))
  return {
    key: `signal:${r.id}`,
    kind: "signal",
    id: String(r.id),
    title: str(r.title) ?? str(r.raw_title) ?? "Untitled draft",
    detail: orgName,
    source: str(r.source_name) ?? SIGNAL_SOURCE_LABEL[String(r.source)] ?? String(r.source ?? "Unknown"),
    at: String(r.created_at),
    priority,
    badges,
    href: "/admin/signals",
    sourceUrl: str(r.source_url),
    draftHref: null,
  }
}

/** A company waiting in Admin › To vet. */
export function companyItem(r: Row): DeskItem {
  const siren = String(r.siren)
  const research = (r.research ?? null) as Row | null
  const name = str(r.name) ?? siren
  const brand = str(r.brand) ?? str(research?.brand)
  const facts = [
    brand && brand.toLowerCase() !== name.toLowerCase() ? `trades as ${brand}` : null,
    str(r.city),
    str(r.naf_label),
  ].filter(Boolean)
  const badges: string[] = []
  if (r.is_new_company) badges.push("Newly registered")
  if (research?.verdict === "startup") badges.push("Looks like a startup")
  if (research?.verdict === "consultancy") badges.push("Looks like a service business")
  const website = str(research?.website)
  return {
    key: `company:${siren}`,
    kind: "company",
    id: siren,
    title: name,
    detail: str(research?.summary) ?? (facts.length ? facts.join(" · ") : null),
    source: str(r.list_name) ?? "To vet",
    at: String(r.first_seen_at),
    priority: num(r.score),
    badges,
    href: "/admin/leads",
    sourceUrl: website,
    draftHref: draftHref({ siren, name: brand ?? name, urls: [website] }),
  }
}

/** A possible founder or project from the early-detection sources (Admin › Candidates). */
export function personItem(r: Row, sourceName: string | null): DeskItem {
  const project = one(r.projects as Row | Row[] | null)
  const relevance = num(r.ai_relevance)
  const badges: string[] = []
  if (r.founder_stage) badges.push("Founders to watch")
  if (r.state === "under_review") badges.push("Under review")
  if (r.is_backfill) badges.push("History import")
  const title = str(r.title) ?? str(project?.brand_name) ?? "Unnamed candidate"
  return {
    key: `person:${r.id}`,
    kind: "person",
    id: String(r.id),
    title,
    detail: str(r.why_surfaced) ?? str(r.summary),
    source: sourceName ?? "Early detection",
    at: String(r.last_evidence_at ?? r.created_at),
    priority: relevance === null ? null : Math.round(relevance * 100),
    badges,
    href: `/admin/candidates/${r.id}`,
    sourceUrl: null,
    draftHref: draftHref({ candidate: String(r.id), name: str(project?.brand_name) }),
  }
}

export type DeskSort = "newest" | "priority"

/** All items, newest first, or most promising first (unknown scores last, then newest). */
export function sortItems(items: DeskItem[], sort: DeskSort): DeskItem[] {
  const byDate = (a: DeskItem, b: DeskItem) => b.at.localeCompare(a.at)
  return [...items].sort(sort === "priority"
    ? (a, b) => (b.priority ?? -1) - (a.priority ?? -1) || byDate(a, b)
    : byDate)
}

/** Labels for the day headings in the list ("Today", "Yesterday", "Mon 29 Dec"). Paris time. */
export function dayLabel(iso: string, now = new Date()): string {
  const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Paris" })
  const day = fmt(new Date(iso))
  if (day === fmt(now)) return "Today"
  if (day === fmt(new Date(now.getTime() - 86_400_000))) return "Yesterday"
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Paris" })
}
