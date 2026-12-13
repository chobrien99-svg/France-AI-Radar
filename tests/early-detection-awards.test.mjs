// Early Detection: the i-Lab and i-Nov connectors, the weekly schedule for
// yearly award lists, and history imports that take more than one read.
// Sample files are synthetic (invented names) in the shape of the real
// Opendatasoft exports. Run with `npm test`.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { fakeSupabase } from "./fake-supabase.mjs"
import { parseCsv } from "@/lib/connectors/csv"
import { ilabAdapter } from "@/lib/connectors/ilab"
import { inovAdapter } from "@/lib/connectors/inov"
import { iphdAdapter } from "@/lib/connectors/iphd"
import { parseList, siren, website } from "@/lib/connectors/ods"
import { runSource } from "@/lib/connectors/run"
import { nextCheck } from "@/lib/connectors/schedule"

const ILAB = readFileSync(new URL("./fixtures/early-detection/ilab.csv", import.meta.url), "utf8")
const INOV = readFileSync(new URL("./fixtures/early-detection/inov.csv", import.meta.url), "utf8")
const noSleep = async () => {}
// The i-Lab sample without its unreadable row (Anne Roux has no project name).
const ILAB_CLEAN = ILAB.split(/\r?\n/).filter((l) => !l.includes(";Roux;")).join("\n")
const PUBLIC_TABLES = ["organizations", "people", "organization_people", "signals", "product_organizations", "funding_rounds", "legal_entities", "program_organizations", "programs", "program_editions"]
const snapshot = (tables) => JSON.stringify(PUBLIC_TABLES.map((t) => tables[t] ?? []))

const rpc = {
  detection_match_people: () => ({ data: [], error: null }),
  detection_match_organizations: ({ p_name }, tables) => ({
    data: (tables.organizations ?? []).filter((o) => o.name.toLowerCase().includes(p_name.toLowerCase().split(" ")[0]))
      .map((o) => ({ ...o, score: 0.7 })),
    error: null,
  }),
}

function seed() {
  const trivision = { id: "o-tri", name: "Trivision", slug: "trivision", organization_type: "startup" }
  const windsense = { id: "o-wind", name: "WindSense", slug: "windsense", organization_type: "startup" }
  return {
    detection_sources: [
      { id: "src-ilab", slug: "esr-ilab", enabled: true, cursor: null, last_success_at: null, consecutive_failures: 0, history_complete: false },
      { id: "src-inov", slug: "esr-inov", enabled: true, cursor: null, last_success_at: null, consecutive_failures: 0, history_complete: false },
    ],
    organizations: [trivision, windsense],
    // The fake client returns rows as stored, so the joined organization is stored on the row.
    legal_entities: [
      { id: "le-1", siren: "912345678", organization_id: "o-tri", organizations: trivision },
      { id: "le-2", siren: "934567890", organization_id: "o-wind", organizations: windsense },
    ],
    programs: [{ id: "prog-ilab", slug: "i-lab", name: "i-Lab" }, { id: "prog-inov", slug: "i-nov", name: "i-Nov" }],
    program_editions: [{ id: "ed-ilab-2026", program_id: "prog-ilab", year: 2026 }],
    people: [], signals: [], product_organizations: [], organization_people: [], funding_rounds: [], program_organizations: [],
  }
}

const serve = (body) => async () => new Response(body, { status: 200 })

test("helpers: list fields, SIREN and website clean-up", () => {
  assert.deepEqual(parseList("['A lab', 'B lab']"), ["A lab", "B lab"])
  assert.deepEqual(parseList("A;B"), ["A", "B"])
  assert.deepEqual(parseList(""), [])
  assert.equal(siren("912 345 678"), "912345678")
  assert.equal(siren("91234567800011"), "912345678")
  assert.equal(siren("12345"), null)
  assert.equal(website("trivision.example"), "https://trivision.example/")
  assert.equal(website("Non disponible"), null)
})

test("i-Lab connector: only recent editions, no gender or e-mail stored, stable keys", async () => {
  const { items } = await ilabAdapter.fetchItems(serve(ILAB), null)
  assert.equal(items.length, 4, "the 2019 laureate is left out")
  const item = ilabAdapter.normalize(items[0])
  assert.equal(item.externalId, "2026:pxl-9001")
  assert.equal(item.editionYear, 2026)
  assert.ok(!("genre" in item.payload) && !("email" in item.payload), "gender and e-mail never stored")
  assert.ok(!JSON.stringify(item.payload).includes("@example.fr"))
  assert.match(item.payload.resume, /\nPremière ligne/, "paragraphs kept")
  assert.throws(() => ilabAdapter.normalize(items[3]), /missing/)
  assert.equal(ilabAdapter.looseKey(items[3]), "2026:anne-roux")

  const company = ilabAdapter.toCandidate(item)
  assert.equal(company.kind, "company")
  assert.equal(company.project.commercializationStatus, "incorporated")
  assert.deepEqual(company.subjects.find((s) => s.role === "company").identifiers, { siren: "912345678", website: "https://trivision.example/" })
  assert.deepEqual(company.subjects.find((s) => s.role === "lab"), { role: "lab", name: "Institut de recherche en informatique (IRI)", affiliation: null, identifiers: { rnsr: "200012345A" } })
  assert.match(company.whySurfaced, /Grand Prix/)

  const emerging = ilabAdapter.toCandidate(ilabAdapter.normalize(items[1]))
  assert.equal(emerging.kind, "project", "no company yet")
  assert.equal(emerging.project.commercializationStatus, "awarded")
  assert.deepEqual(emerging.subjects.find((s) => s.role === "institution").identifiers, { uai: "0751234X" })
})

test("i-Nov connector: companies with their grant, recent waves only", async () => {
  const { items } = await inovAdapter.fetchItems(serve(INOV), null)
  assert.equal(items.length, 2, "the 2018 wave is left out")
  const item = inovAdapter.normalize(items[0])
  assert.equal(item.externalId, "w13:predimaint:windsense")
  assert.ok(!("coordinates" in item.payload))
  const c = inovAdapter.toCandidate(item)
  assert.equal(c.kind, "company")
  assert.equal(c.award.awardType, "grant", "a grant, never a funding round")
  assert.equal(c.award.amountEur, 450000)
  assert.match(c.whySurfaced, /€450,000 grant for a €1,500,000 project/)
})

test("a changed column layout fails loudly instead of storing empty items", async () => {
  await assert.rejects(() => inovAdapter.fetchItems(serve("a;b\n1;2\n"), null), /columns changed/)
})

test("history import: AI candidates only, SIREN matches first, nothing written to Navigator tables", async () => {
  const db = fakeSupabase(seed(), { rpc })
  const before = snapshot(db.tables)

  const ilab = await runSource(db.client, "esr-ilab", { kind: "backfill", fetchImpl: serve(ILAB), sleep: noSleep })
  assert.equal(ilab.newRecords, 3)
  assert.equal(ilab.failedRecords, 1)
  assert.equal(ilab.candidatesCreated, 2, "TRIVISION and LEXIA; the cement maker isn't AI")
  const inov = await runSource(db.client, "esr-inov", { kind: "backfill", fetchImpl: serve(INOV), sleep: noSleep })
  assert.equal(inov.candidatesCreated, 1)
  assert.equal(inov.historyComplete, true)

  assert.equal(snapshot(db.tables), before, "Navigator tables untouched")
  const cands = db.tables.detection_candidates
  assert.ok(cands.every((c) => c.is_backfill), "a history import is never news")

  const tri = cands.find((c) => c.title.startsWith("TRIVISION"))
  const subject = db.tables.candidate_subjects.find((s) => s.candidate_id === tri.id && s.role === "company")
  assert.equal(subject.status, "proposed", "never linked without an editor")
  assert.equal(subject.match_options[0].id, "o-tri")
  assert.match(subject.match_options[0].basis, /same SIREN/)
  assert.equal(subject.match_options.filter((o) => o.id === "o-tri").length, 1, "not listed twice")

  const grant = db.tables.awards.find((a) => a.program_name === "i-Nov")
  assert.equal(grant.amount, 450000)
  assert.equal(grant.currency, "EUR")
})

test("a large history import that runs out of time finishes on the next read and stays history", async () => {
  const db = fakeSupabase(seed(), { rpc })
  let t = 0
  const clock = () => (t += 1000)   // each look at the time is one second later
  const first = await runSource(db.client, "esr-ilab", { kind: "backfill", fetchImpl: serve(ILAB_CLEAN), sleep: noSleep, clock, budgetMs: 1_500 })
  assert.equal(first.status, "partial")
  assert.ok(first.leftForNextRun > 0)
  assert.equal(first.historyComplete, false, "not complete while items are unchecked")
  assert.equal(db.tables.detection_sources.find((s) => s.slug === "esr-ilab").history_complete, false)

  assert.equal(first.failedRecords, 0)
  const second = await runSource(db.client, "esr-ilab", { kind: "cron", fetchImpl: serve(ILAB_CLEAN), sleep: noSleep })
  assert.equal(second.leftForNextRun, 0)
  assert.equal(second.newRecords, 0)
  assert.equal(second.historyComplete, true)
  assert.equal(db.tables.detection_candidates.length, 2)
  assert.ok(db.tables.detection_candidates.every((c) => c.is_backfill), "finished later, still history")
})

test("schedule: yearly lists are checked weekly; unfinished history imports every night", () => {
  for (const a of [iphdAdapter, ilabAdapter, inovAdapter]) assert.equal(a.checkEveryDays, 7)
  const last = "2026-12-13T02:47:50Z"
  const done = { slug: "esr-ilab", last_success_at: last, history_complete: true }
  const next = nextCheck(done, 7)
  assert.ok(next > new Date("2026-12-19T02:47:00Z") && next < new Date("2026-12-20T02:47:00Z"))
  assert.ok(nextCheck(done, 7) < new Date("2026-12-20T02:47:00Z"), "a job starting a few minutes early still runs on day 7")
  assert.equal(nextCheck({ ...done, history_complete: false }, 7), null)
  assert.equal(nextCheck({ ...done, last_success_at: null }, 7), null)
  assert.equal(nextCheck(done, 1), null, "nightly sources are always due")
})

test("CSV reader handles the raw-field exports", () => {
  const rows = parseCsv(INOV)
  assert.equal(rows[0].vague, "Vague 13")
  assert.equal(rows[0].coordinates, "{'geo_point': [1, 2]}")
})

test("a corrected grant amount updates the award", async () => {
  const db = fakeSupabase(seed(), { rpc })
  await runSource(db.client, "esr-inov", { kind: "backfill", fetchImpl: serve(INOV), sleep: noSleep })
  await runSource(db.client, "esr-inov", { kind: "cron", fetchImpl: serve(INOV.replace("450000.0", "600000.0")), sleep: noSleep })
  assert.equal(db.tables.awards.find((a) => a.program_name === "i-Nov").amount, 600000)
})

test("a version left unchecked by a stopped run is retired when the publisher changes the item", async () => {
  const db = fakeSupabase(seed(), { rpc })
  let t = 0
  const clock = () => (t += 1000)
  const first = await runSource(db.client, "esr-inov", { kind: "backfill", fetchImpl: serve(INOV), sleep: noSleep, clock, budgetMs: 500 })
  assert.equal(first.leftForNextRun, 2, "stopped before checking anything")
  const changed = INOV.replace("Des modèles de machine learning", "Des modèles d'apprentissage automatique")
  const second = await runSource(db.client, "esr-inov", { kind: "cron", fetchImpl: serve(changed), sleep: noSleep })
  assert.equal(second.leftForNextRun, 0)
  assert.equal(second.historyComplete, true, "the old, unchecked version no longer blocks the history import")
  assert.ok(db.tables.source_records.every((r) => r.processed_at))
})
