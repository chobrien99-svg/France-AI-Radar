// Signal desk: the one list built from the three review queues, and "Paste
// anything" (Claude's list of finds, checked, then filed into the right queue),
// with the network (Claude API, company directory) replaced by canned replies.
// Run with `npm test`.
import { test, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"
import { fakeSupabase } from "./fake-supabase.mjs"
import { companyItem, dayLabel, draftHref, personItem, signalItem, sortItems } from "@/lib/desk/items"
import { cleanSiren, parseDirectorySearch, sirensInText, validateFinds } from "@/lib/desk/paste"
import { triagePaste } from "@/lib/desk/triage"

// ---------------------------------------------------------------- the list

test("each queue becomes a desk item with a link to act on it", () => {
  const s = signalItem({
    id: "c1", source: "google_news", source_url: "https://news.example/a", source_name: null, raw_title: "raw",
    title: "Jemba raises €3M", signal_type: "fundraising", strength: 4, confidence: 0.9, possible_duplicate_signal_id: "s9",
    created_at: "2026-12-30T08:00:00Z", organizations: { name: "Jemba", slug: "jemba" },
  })
  assert.equal(s.kind, "signal")
  assert.equal(s.detail, "Jemba")
  assert.equal(s.source, "Google News")
  assert.equal(s.priority, 88)
  assert.deepEqual(s.badges, ["Possible duplicate", "Funding"])
  assert.equal(s.href, "/admin/signals")
  assert.equal(s.draftHref, null)

  const c = companyItem({
    siren: "131609539", name: "CLARA SOLUTIONS", brand: null, list_name: "IA SAS", is_new_company: true,
    first_seen_at: "2026-12-29T10:00:00Z", city: "Bussy", naf_label: "Software", score: 75,
    research: { verdict: "startup", summary: "Three founders building an AI assistant.", website: "https://clara-solutions.fr/" },
  })
  assert.equal(c.title, "CLARA SOLUTIONS")
  assert.equal(c.detail, "Three founders building an AI assistant.")
  assert.equal(c.priority, 75)
  assert.deepEqual(c.badges, ["Newly registered", "Looks like a startup"])
  assert.equal(c.draftHref, "/admin/startups/import?siren=131609539&name=CLARA+SOLUTIONS&url=https%3A%2F%2Fclara-solutions.fr%2F")

  const p = personItem({
    id: "d1", state: "under_review", title: "Physicae", why_surfaced: "i-PhD 2026 winner, AI terms", ai_relevance: "0.82",
    is_backfill: false, founder_stage: "exploring", created_at: "2026-12-01T00:00:00Z", last_evidence_at: "2026-12-28T00:00:00Z",
    projects: { brand_name: "Physicae" },
  }, "i-PhD")
  assert.equal(p.priority, 82)
  assert.equal(p.source, "i-PhD")
  assert.equal(p.at, "2026-12-28T00:00:00Z")
  assert.deepEqual(p.badges, ["Founders to watch", "Under review"])
  assert.equal(p.href, "/admin/candidates/d1")
  assert.equal(p.draftHref, "/admin/startups/import?name=Physicae&candidate=d1")
})

test("sorting: newest first, or most promising first with unknown scores last", () => {
  const items = [
    { key: "a", at: "2026-12-30T10:00:00Z", priority: null },
    { key: "b", at: "2026-12-29T10:00:00Z", priority: 90 },
    { key: "c", at: "2026-12-31T10:00:00Z", priority: 40 },
  ]
  assert.deepEqual(sortItems(items, "newest").map((i) => i.key), ["c", "a", "b"])
  assert.deepEqual(sortItems(items, "priority").map((i) => i.key), ["b", "c", "a"])
})

test("day headings are in Paris time", () => {
  const now = new Date("2026-12-31T10:00:00Z")
  assert.equal(dayLabel("2026-12-31T08:00:00Z", now), "Today")
  assert.equal(dayLabel("2026-12-30T23:30:00Z", now), "Today") // 00:30 in Paris
  assert.equal(dayLabel("2026-12-30T12:00:00Z", now), "Yesterday")
  assert.equal(dayLabel("2026-12-28T12:00:00Z", now), "Mon 28 Dec")
})

test("draft links carry several source links", () => {
  assert.equal(draftHref({ siren: "123456789", urls: ["https://a.example/", null, "https://b.example/"] }),
    "/admin/startups/import?siren=123456789&url=https%3A%2F%2Fa.example%2F&url=https%3A%2F%2Fb.example%2F")
})

// ---------------------------------------------------------------- paste: checking Claude's answer

const PASTE = `Alerte Pappers : nouvelles entreprises
NEURALCRAFT (SIREN 912 345 678) - Paris - développement de solutions d'intelligence artificielle
Jemba lève 3 M€ pour son assistant IA https://news.example/jemba-leve-3m
Also: ORBITAL MINDS SAS, siret 98765432100015`

test("Claude's finds are checked against the pasted text", () => {
  const finds = validateFinds({ finds: [
    { kind: "company", name: "NEURALCRAFT", siren: "912 345 678", url: null, headline: "AI solutions, Paris", summary: "", date: null, ai_related: true },
    { kind: "news", name: "Jemba", siren: null, url: "https://news.example/jemba-leve-3m", headline: "Jemba raises €3M", summary: "x", date: "2026-12-30", ai_related: true },
    { kind: "news", name: "Ghost", siren: "12", url: "https://invented.example/", headline: "h", summary: "", date: "2026-13-45", ai_related: false },
    { kind: "robot", name: "Nope" },
    { kind: "person", name: "", headline: "no name" },
  ] }, PASTE)
  assert.equal(finds.length, 3)
  assert.equal(finds[0].siren, "912345678")
  assert.equal(finds[1].url, "https://news.example/jemba-leve-3m")
  // A link that isn't in the text, a bad SIREN and an impossible date are dropped.
  assert.equal(finds[2].url, null)
  assert.equal(finds[2].siren, null)
  assert.equal(finds[2].date, null)
  assert.deepEqual(validateFinds("nonsense", PASTE), [])
})

test("SIRENs and SIRETs are read from the text", () => {
  assert.deepEqual(sirensInText(PASTE), ["912345678", "987654321"])
  assert.deepEqual(sirensInText("Jemba raised 100 000 000 euros for its AI assistant."), [])
  assert.deepEqual(sirensInText("ACME SAS, RCS Paris 912 345 678"), ["912345678"])
  assert.equal(cleanSiren("987 654 321 00015"), "987654321")
  assert.equal(cleanSiren("12345"), null)
})

test("directory name search keeps open companies only", () => {
  const matches = parseDirectorySearch({ results: [
    { siren: "111111111", nom_complet: "ORBITAL MINDS", siege: { libelle_commune: "LYON" }, date_creation: "2026-11-02", activite_principale: "62.01Z" },
    { siren: "222222222", nom_complet: "ORBITAL MINDS CONSEIL", etat_administratif: "C" },
    { siren: "bad" },
  ] })
  assert.deepEqual(matches, [{ siren: "111111111", name: "ORBITAL MINDS", city: "LYON", created_on: "2026-11-02", activity: "62.01Z" }])
})

// ---------------------------------------------------------------- paste: filing each find

let claudeBodies
// The Claude client is created once and keeps the fetch it first saw, so failures are switched on here.
let claudeFails = false
const realFetch = globalThis.fetch

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "test-key"
  process.env.LEAD_RESEARCH_PER_DAY = "0"
  claudeBodies = []
  claudeFails = false
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
    const message = (text) => json({
      id: "msg", type: "message", role: "assistant", model: "m", stop_reason: "end_turn", stop_sequence: null,
      usage: { input_tokens: 100, output_tokens: 100 }, content: [{ type: "text", text }],
    })
    if (url.startsWith("https://recherche-entreprises.api.gouv.fr/search")) {
      const q = new URL(url).searchParams.get("q")
      if (q === "ORBITAL MINDS") return json({ results: [{ siren: "987654321", nom_complet: "ORBITAL MINDS" }, { siren: "333333333", nom_complet: "ORBITAL MINDS LAB", siege: { libelle_commune: "NANTES" } }] })
      return json({ results: [] })
    }
    if (url.startsWith("https://api.anthropic.com/")) {
      if (claudeFails) return json({ type: "error", error: { type: "authentication_error", message: "bad key" } }, 401)
      const body = JSON.parse(init.body)
      claudeBodies.push({ body, headers: init.headers })
      if (body.output_config?.format?.schema?.properties?.finds) {
        return message(JSON.stringify({ finds: [
          { kind: "company", name: "NEURALCRAFT", siren: "912345678", url: null, headline: "AI solutions", summary: "", date: null, ai_related: true },
          { kind: "news", name: "Jemba", siren: null, url: "https://news.example/jemba-leve-3m", headline: "Jemba raises €3M", summary: "Seed round for its AI assistant.", date: "2026-12-30", ai_related: true },
          { kind: "company", name: "ORBITAL MINDS", siren: null, url: null, headline: "New SAS", summary: "", date: null, ai_related: false },
          { kind: "person", name: "Ada Martin", siren: null, url: null, headline: "i-PhD winner", summary: "", date: null, ai_related: true },
        ] }))
      }
      // The usual nightly analysis, for the Jemba news.
      assert.match(body.messages[0].content, /Jemba/)
      return message(JSON.stringify({
        is_about_company: true, confidence: 0.9, signal_type: "fundraising", title: "Jemba raises €3M seed round",
        description: "Jemba raised €3M.", signal_date: "2026-12-30", strength: 4, funding_amount_eur: 3, funding_stage: "seed",
        investors: null, reasoning: "Names Jemba and its AI assistant.",
      }))
    }
    return new Response("not found", { status: 404 })
  }
})

afterEach(() => {
  globalThis.fetch = realFetch
  delete process.env.LEAD_RESEARCH_PER_DAY
})

function seed() {
  return fakeSupabase({
    product_organizations: [{ organization_id: "org-jemba", "product_catalog.slug": "ai-radar" }],
    organizations: [{ id: "org-jemba", name: "Jemba", slug: "jemba", website: null, short_description: "AI assistant", description: null }],
    monitoring_state: [],
    legal_entities: [{ organization_id: "org-jemba", siren: "900000001" }, { organization_id: "org-navigator", siren: "987654321" }],
    signal_candidates: [],
    signals: [],
    company_leads: [],
  })
}

test("a paste is filed: news drafted, new company to vet, unknown name looked up, person noted", async () => {
  const db = seed()
  const result = await triagePaste(db.client, PASTE, "Pappers alert", Date.now() + 60_000)
  assert.equal(result.error, undefined)
  const by = Object.fromEntries(result.finds.map((f) => [f.name, f.outcome]))

  assert.equal(by.Jemba.status, "queued_signal")
  const draft = db.tables.signal_candidates[0]
  assert.equal(draft.organization_id, "org-jemba")
  assert.equal(draft.status, "pending")
  assert.equal(draft.source_name, "Pasted: Pappers alert")
  assert.equal(draft.source_url, "https://news.example/jemba-leve-3m")

  assert.deepEqual(by.NEURALCRAFT, { status: "added_to_vet", siren: "912345678" })
  assert.equal(db.tables.company_leads.find((l) => l.siren === "912345678").list_name, "Pasted: Pappers alert")

  // Already in the shared database (a Navigator company) → not offered again.
  assert.deepEqual(by["ORBITAL MINDS"], { status: "matches", matches: [{ siren: "333333333", name: "ORBITAL MINDS LAB", city: "NANTES", created_on: null, activity: null }] })
  // The SIRET in the text belongs to that same database company: not added.
  assert.equal(by["987654321"].status, "noted")
  assert.equal(by["Ada Martin"].status, "noted")

  // Extraction asks for structured output with the safety fallback on.
  const first = claudeBodies[0]
  assert.equal(first.body.model, "claude-opus-5-6")
  assert.equal(first.body.fallbacks, "default")
  assert.equal(first.body.output_config.effort, "low")

  // Pasting the same text again adds nothing twice.
  const again = await triagePaste(db.client, PASTE, "Pappers alert", Date.now() + 60_000)
  const by2 = Object.fromEntries(again.finds.map((f) => [f.name, f.outcome]))
  assert.equal(by2.Jemba.status, "already_queued")
  assert.equal(by2.NEURALCRAFT.status, "already_on_vet")
  assert.equal(db.tables.signal_candidates.length, 1)
})

test("a Claude API failure is reported, nothing is stored", async () => {
  claudeFails = true
  const db = seed()
  const result = await triagePaste(db.client, PASTE, "Email", Date.now() + 60_000)
  assert.equal(result.error, "ANTHROPIC_API_KEY is invalid")
  assert.equal(result.finds.length, 0)
  assert.equal(db.tables.company_leads.length, 0)
})
