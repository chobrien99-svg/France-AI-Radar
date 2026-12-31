// Founders to watch, subscriber side (lib/detection/founder-watch.ts): the
// editor-written card, what subscribers can and can't see, follows and the
// stage-move email. In-memory database, email API stubbed. Run with `npm test`.
import { test, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"
import { fakeSupabase } from "./fake-supabase.mjs"
import {
  founderWatchIsPublic, founderWatchAccess, setListing, loadFounderWatchCards, setFollow, sendFounderWatchAlerts, listingProblems,
} from "@/lib/detection/founder-watch"
import { setFounderStage, changeState } from "@/lib/detection/review"

let sent
const realFetch = globalThis.fetch
beforeEach(() => {
  sent = []
  process.env.RESEND_API_KEY = "test"
  globalThis.fetch = async (_url, init) => { sent.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }) }
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY })

const cand = (id, extra = {}) => ({
  id, title: id.toUpperCase(), state: "watching", project_id: `proj-${id}`, founder_stage: null, founder_stage_at: null,
  listed_at: null, listing_headline: null, listing_people: null, listing_lab: null, ...extra,
})
const profile = (id, tier, status = "active", extra = {}) => ({
  id, email: `${id}@example.com`, full_name: `${id} Person`, subscription_tier: tier, subscription_status: status, trial_ends_at: null, is_admin: false, ...extra,
})

function seed() {
  return {
    detection_candidates: [cand("neuroseg"), cand("quiet"), cand("early")],
    projects: [
      { id: "proj-neuroseg", name: "NEUROSEG", brand_name: "NeuroSeg" },
      { id: "proj-quiet", name: "QUIET", brand_name: null },
      { id: "proj-early", name: "EARLY", brand_name: null },
    ],
    awards: [{ id: "aw-1", recipient_project_id: "proj-neuroseg", program_name: "i-PhD", title: "i-PhD", category: "Grand Prix", edition_year: 2025, source_record_id: "sr-1" }],
    source_records: [{ id: "sr-1", url: "https://data.enseignementsup-recherche.gouv.fr/explore/x" }],
    candidate_events: [],
    founder_watch_follows: [],
    profiles: [profile("pro", "professional"), profile("explorer", "explorer"), profile("lapsed", "professional", "canceled"), profile("boss", null, null, { is_admin: true })],
    people: [], organizations: [], signals: [],
  }
}

const editor = "admin-1"
const card = { headline: "AI segmentation of brain MRI", people: "J. Martin, PhD (i-PhD laureate)", lab: "ICM, Paris" }

test("the switch is off unless FOUNDERS_TO_WATCH_PUBLIC=on; access by plan", () => {
  assert.equal(founderWatchIsPublic({}), false)
  assert.equal(founderWatchIsPublic({ FOUNDERS_TO_WATCH_PUBLIC: "yes" }), false)
  assert.equal(founderWatchIsPublic({ FOUNDERS_TO_WATCH_PUBLIC: " ON " }), true)
  const [pro, explorer, lapsed, boss] = seed().profiles
  // Off: only admins, as a preview.
  assert.deepEqual([pro, explorer, lapsed, boss, null].map((p) => founderWatchAccess(p, false)), ["none", "none", "none", "preview", "none"])
  // On: Professional sees it all, Explorer sees the page is there, no plan sees nothing.
  assert.deepEqual([pro, explorer, lapsed, boss, null].map((p) => founderWatchAccess(p, true)), ["full", "locked", "none", "full", "none"])
})

test("an editor writes and lists a card; only public stages, required text, no contact details or LinkedIn", async () => {
  const db = fakeSupabase(seed())
  const t = db.tables
  const c = t.detection_candidates[0]

  await assert.rejects(setListing(db.client, c.id, editor, { ...card, list: true }), /Set the stage first/)
  await setFounderStage(db.client, c.id, "on_radar", editor, { reason: "strong papers", aiConfirmed: true })
  await assert.rejects(setListing(db.client, c.id, editor, { ...card, list: true }), /Set the stage first/, "On the radar stays staff-only")
  await setFounderStage(db.client, c.id, "building", editor, { reason: "i-Lab creation prize 2026", aiConfirmed: true })
  await assert.rejects(setListing(db.client, c.id, editor, { ...card, headline: " ", list: true }), /one-line description/)
  await assert.rejects(setListing(db.client, c.id, editor, { ...card, people: "", list: true }), /people's names/)
  await assert.rejects(setListing(db.client, c.id, editor, { ...card, people: "J. Martin (jm@lab.fr)", list: true }), /email/)
  await assert.rejects(setListing(db.client, c.id, editor, { ...card, people: "J. Martin, 06 12 34 56 78", list: true }), /phone/)
  await assert.rejects(setListing(db.client, c.id, editor, { ...card, lab: "linkedin.com/in/jmartin", list: true }), /LinkedIn/)
  for (const phone of ["+33 6 12 34 56 78", "+33612345678", "+33 (0)6 12 34 56 78", "06.12.34.56.78", "+44 20 7946 0958"]) {
    assert.match(listingProblems(`J. Martin ${phone}`) ?? "", /phone/, phone)
  }
  assert.equal(listingProblems("Inria Saclay, 2025"), null)
  assert.equal(listingProblems("i-PhD 2025, i-Lab 2026"), null)

  // A draft isn't shown.
  await setListing(db.client, c.id, editor, { ...card, list: false })
  assert.equal(c.listed_at, null)
  assert.equal((await loadFounderWatchCards(db.client)).cards.length, 0)
  const draftPreview = (await loadFounderWatchCards(db.client, { previewId: c.id })).cards
  assert.equal(draftPreview.length, 1, "the editor can preview a draft")

  assert.deepEqual(await setListing(db.client, c.id, editor, { ...card, list: true }), { listed: true, change: "listed" })
  const { cards, counts } = await loadFounderWatchCards(db.client)
  assert.equal(cards.length, 1)
  assert.deepEqual(counts, { exploring: 0, building: 1, registered: 0 })
  const shown = cards[0]
  assert.equal(shown.name, "NeuroSeg")
  assert.equal(shown.stageLabel, "Building")
  assert.equal(shown.people, card.people)
  assert.deepEqual(shown.evidence, [{ label: "i-PhD · 2025 · Grand Prix", url: "https://data.enseignementsup-recherche.gouv.fr/explore/x" }])
  assert.deepEqual(shown.history.map((h) => h.stage), ["building"], "the trail shows public stages only")
  // Nothing from the editor's notes reaches the card.
  assert.ok(!JSON.stringify(shown).includes("i-Lab creation prize 2026"))
  assert.ok(!JSON.stringify(shown).includes("strong papers"))

  const logged = t.candidate_events.filter((e) => e.action === "listing_changed").map((e) => e.details.change)
  assert.deepEqual(logged, ["draft_saved", "listed"])
  assert.deepEqual([t.people.length, t.organizations.length, t.signals.length], [0, 0, 0], "nothing written to public tables")
})

test("a card leaves the list when its stage goes Cooling or the candidate is rejected, and needs re-listing", async () => {
  const db = fakeSupabase(seed())
  const [a, b] = db.tables.detection_candidates
  for (const c of [a, b]) {
    await setFounderStage(db.client, c.id, "exploring", editor, { reason: "i-PhD 2025", aiConfirmed: true })
    await setListing(db.client, c.id, editor, { ...card, list: true })
  }
  assert.equal((await loadFounderWatchCards(db.client)).cards.length, 2)

  await setFounderStage(db.client, a.id, "cooling", editor, { reason: "quiet for a year", aiConfirmed: true })
  assert.equal(a.listed_at, null)
  await setFounderStage(db.client, a.id, "building", editor, { reason: "back at it", aiConfirmed: true })
  assert.equal(a.listed_at, null, "coming back doesn't re-list by itself")

  await changeState(db.client, b.id, "rejected", editor)
  assert.equal(b.listed_at, null)
  assert.equal((await loadFounderWatchCards(db.client)).cards.length, 0)
})

test("follows: only listed cards; one email per stage move, only to Professional followers, only when switched on", async () => {
  const db = fakeSupabase(seed())
  const [a, , early] = db.tables.detection_candidates
  await setFounderStage(db.client, a.id, "exploring", editor, { reason: "i-PhD 2025", aiConfirmed: true })
  await setListing(db.client, a.id, editor, { ...card, list: true })
  await setFounderStage(db.client, early.id, "on_radar", editor, { reason: "papers", aiConfirmed: true })

  await assert.rejects(setFollow(db.client, "pro", early.id, true), /isn't on Founders to watch/)
  for (const u of ["pro", "explorer", "lapsed"]) await setFollow(db.client, u, a.id, true)
  await setFollow(db.client, "pro", a.id, true) // twice is fine
  assert.equal(db.tables.founder_watch_follows.filter((f) => f.user_id === "pro").length, 1)
  // Backdate the follows so the next move counts as after them.
  for (const f of db.tables.founder_watch_follows) f.created_at = "2026-01-01T00:00:00.000Z"
  assert.equal((await loadFounderWatchCards(db.client, { userId: "pro", followingOnly: true })).cards.length, 1)

  await setFounderStage(db.client, a.id, "building", editor, { reason: "full time now", aiConfirmed: true })
  // The real table stamps created_at itself; the in-memory one doesn't.
  for (const e of db.tables.candidate_events) e.created_at ??= new Date(Date.now() - 1000).toISOString()

  const off = await sendFounderWatchAlerts(db.client, false)
  assert.equal(off.skipped, true)
  assert.equal(sent.length, 0, "nothing is emailed while the list is switched off")

  const on = await sendFounderWatchAlerts(db.client, true)
  assert.equal(on.emails, 1)
  assert.deepEqual(sent.map((m) => m.to), ["pro@example.com"], "Explorer and lapsed followers get nothing")
  assert.match(sent[0].subject, /NeuroSeg moved to Building/)
  assert.ok(!sent[0].text.includes("full time now"), "the editor's note is never emailed")

  await sendFounderWatchAlerts(db.client, true)
  assert.equal(sent.length, 1, "the same move isn't emailed twice")
  const pro = db.tables.founder_watch_follows.find((f) => f.user_id === "pro")
  assert.equal(pro.last_notified_at, db.tables.candidate_events.filter((e) => e.action === "stage_changed").at(-1).created_at, "the cursor is the emailed move, not the job's start")

  // A move saved later (e.g. while a run was in progress) is still sent, once.
  await setFounderStage(db.client, a.id, "registered", editor, { reason: "company filed", aiConfirmed: true })
  for (const e of db.tables.candidate_events) e.created_at ??= new Date().toISOString()
  await sendFounderWatchAlerts(db.client, true)
  await sendFounderWatchAlerts(db.client, true)
  assert.equal(sent.length, 2)
  assert.match(sent[1].subject, /moved to Company registered/)

  await setFollow(db.client, "pro", a.id, false)
  assert.equal(db.tables.founder_watch_follows.filter((f) => f.user_id === "pro").length, 0)
})
