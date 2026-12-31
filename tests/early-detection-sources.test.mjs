// Early Detection: the ANR research-grant and BODACC new-company connectors.
// Replies are synthetic (invented companies) in the shape of the real APIs.
// Run with `npm test`.
import { test } from "node:test"
import assert from "node:assert/strict"
import { fakeSupabase } from "./fake-supabase.mjs"
import { anrAdapter, decisionYear } from "@/lib/connectors/anr"
import { bodaccCreationsAdapter, creationQuery, isCompanyNotice, looksLikeServices } from "@/lib/connectors/bodacc-creations"
import { runSource } from "@/lib/connectors/run"

const noSleep = async () => {}
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
const PUBLIC_TABLES = ["organizations", "people", "organization_people", "signals", "product_organizations", "funding_rounds", "legal_entities", "program_organizations", "programs", "program_editions", "grants"]
const snapshot = (tables) => JSON.stringify(PUBLIC_TABLES.map((t) => tables[t] ?? []))
const rpc = {
  detection_match_people: () => ({ data: [], error: null }),
  detection_match_organizations: () => ({ data: [], error: null }),
}
const seed = (slug) => ({
  detection_sources: [{ id: `src-${slug}`, slug, enabled: true, cursor: null, last_success_at: null, consecutive_failures: 0, history_complete: false }],
  organizations: [], legal_entities: [], programs: [], program_editions: [], people: [], signals: [],
  product_organizations: [], organization_people: [], funding_rounds: [], program_organizations: [], grants: [],
})

// ---------------------------------------------------------------- ANR
const Y = new Date().getUTCFullYear() % 100
const thisYear = 2000 + Y
const partner = (code, n, name, category, extra = {}) => ({
  __id: n,
  "Projet.Code_Decision": code,
  "Projet.Acronyme": code.split("-")[2],
  "Projet.Partenaire.Code_Decision": `${code}-0${n}`,
  "Projet.Partenaire.Est_coordinateur": n === 1 ? "True" : "False",
  "Projet.Partenaire.Nom_organisme": name,
  "Projet.Partenaire.Categorie_organisme": category,
  "Projet.Partenaire.Code_RNSR": category.startsWith("Laboratoire") ? "200012345A" : null,
  "Projet.Partenaire.Responsable_scientifique.Nom": "MARTIN",
  "Projet.Partenaire.Responsable_scientifique.Prenom": "Claire",
  "Projet.Partenaire.Responsable_scientifique.ORCID": "0000-0001-2345-6789",
  "Projet.Partenaire.Adresse.Ville": "PARIS",
  "Projet.Partenaire.Adresse.Pays": "France",
  "Projet.Partenaire.Aide_allouee.ANR": 120000.5,
  ...extra,
})
const AI_CODE = `ANR-${Y}-TSIA-0001`
const BIO_CODE = `ANR-${Y}-CE18-0002`
const PARTNERS = [
  partner(AI_CODE, 1, "Laboratoire d'informatique (LIX)", "Laboratoire public"),
  partner(AI_CODE, 2, "NEURALDOC", "PME (petite et moyenne entreprise)"),
  partner(BIO_CODE, 1, "Institut de biologie", "Laboratoire public"),
  partner(BIO_CODE, 2, "CEMENTO", "PME (petite et moyenne entreprise)"),
]
const PROJECTS = [
  { "Projet.Code_Decision": AI_CODE, "AAP.Edition": thisYear, "Projet.Acronyme": "TSIA", "Projet.Titre.Francais": "Lecture de documents par apprentissage profond",
    "Projet.Titre.Anglais": "Document reading with deep learning", "Projet.Resume.Anglais": "We train large language models to read invoices.",
    "Programme.Acronyme": "TSIA", "Projet.Montant.AF.Aide_allouee.ANR": 600000, "Projet.T0 scientifique": `${thisYear}-03-01`, "Projet.DOI": `10.1/${AI_CODE}` },
  { "Projet.Code_Decision": BIO_CODE, "AAP.Edition": thisYear, "Projet.Acronyme": "CE18", "Projet.Titre.Francais": "Ciment bas carbone",
    "Projet.Titre.Anglais": "Low-carbon cement", "Programme.Acronyme": "CE18" },
]

function anrFetch(calls = []) {
  return async (url) => {
    calls.push(url)
    const u = new URL(url)
    if (u.hostname === "www.data.gouv.fr") {
      return json({ resources: [
        { id: "res-proj", title: "anr-dgds-depuis-2010-projets-finances-20261202-projets.csv", last_modified: "2026-12-02" },
        { id: "res-part", title: "anr-dgds-depuis-2010-projets-finances-20261202-partenaires.csv", last_modified: "2026-12-02" },
        { id: "res-old", title: "anr-dgds-2005-2009-projets-finances-20261002-projets.csv" },
      ] })
    }
    const q = Object.fromEntries(u.searchParams)
    if (u.pathname.includes("res-part")) {
      let rows = PARTNERS
      if (q["Projet.Code_Decision__contains"]) rows = rows.filter((r) => r["Projet.Code_Decision"].includes(q["Projet.Code_Decision__contains"]))
      if (q["Projet.Partenaire.Categorie_organisme__contains"]) rows = rows.filter((r) => r["Projet.Partenaire.Categorie_organisme"].includes(q["Projet.Partenaire.Categorie_organisme__contains"]))
      if (q["Projet.Code_Decision__exact"]) rows = rows.filter((r) => r["Projet.Code_Decision"] === q["Projet.Code_Decision__exact"])
      return json({ data: rows, links: { next: null } })
    }
    if (u.pathname.includes("res-proj")) {
      let rows = PROJECTS
      if (q["AAP.Edition__exact"]) rows = rows.filter((r) => String(r["AAP.Edition"]) === q["AAP.Edition__exact"])
      if (q["Projet.Code_Decision__exact"]) rows = rows.filter((r) => r["Projet.Code_Decision"] === q["Projet.Code_Decision__exact"])
      return json({ data: rows, links: { next: null } })
    }
    return new Response("not found", { status: 404 })
  }
}

test("ANR: decision year comes from the grant code", () => {
  assert.equal(decisionYear("ANR-26-TSIA-0011"), 2026)
  assert.equal(decisionYear("nope"), null)
})

test("ANR connector: small companies in AI projects only, with grant, lead and lab", async () => {
  const calls = []
  const { items, cursor } = await anrAdapter.fetchItems(anrFetch(calls), null)
  assert.equal(items.length, 1, "the cement project isn't AI; labs aren't candidates")
  assert.equal(cursor.aiProjects, 1)
  assert.ok(calls.some((u) => u.includes("res-part") && u.includes("PME")), "only small-company rows are scanned")
  assert.ok(!calls.some((u) => u.includes("res-old")), "the 2005-2009 file is never read")

  const item = anrAdapter.normalize(items[0])
  assert.equal(item.externalId, `${AI_CODE}-02`)
  assert.equal(item.url, `https://doi.org/10.1/${AI_CODE}`)
  assert.equal(item.eventDate, `${thisYear}-03-01`)
  const c = anrAdapter.toCandidate(item)
  assert.equal(c.kind, "company")
  assert.equal(c.title, "Neuraldoc: TSIA, Document reading with deep learning")
  assert.equal(c.award.awardType, "grant")
  assert.equal(c.award.amountEur, 120001)
  assert.deepEqual(c.subjects.map((s) => s.role), ["company", "person", "lab"])
  assert.deepEqual(c.subjects[1].identifiers, { orcid: "0000-0001-2345-6789" })
  assert.equal(c.subjects[2].identifiers.rnsr, "200012345A")
  assert.match(c.whySurfaced, /partnering in an ANR research project/)
})

test("ANR history import: candidates staff-only, nothing written to Navigator tables", async () => {
  const db = fakeSupabase(seed("anr-projects"), { rpc })
  const before = snapshot(db.tables)
  const s = await runSource(db.client, "anr-projects", { kind: "backfill", fetchImpl: anrFetch(), sleep: noSleep })
  assert.equal(s.status, "succeeded")
  assert.equal(s.candidatesCreated, 1)
  assert.equal(snapshot(db.tables), before)
  assert.ok(db.tables.detection_candidates.every((c) => c.is_backfill))
})

test("ANR: a changed file layout fails loudly", async () => {
  const broken = async (url) => new URL(url).hostname === "www.data.gouv.fr"
    ? json({ resources: [{ id: "res-proj", title: "x-depuis-2010-projets.csv" }, { id: "res-part", title: "x-depuis-2010-partenaires.csv" }] })
    : json({ data: [{ a: 1 }], links: {} })
  await assert.rejects(() => anrAdapter.fetchItems(broken, null), /columns changed/)
})

// ---------------------------------------------------------------- BODACC
const notice = (id, commercant, activite, personne, date = "2026-12-20") => ({
  id, dateparution: date, familleavis: "creation", familleavis_lib: "Créations", commercant,
  registre: ["912 345 678", "912345678"], ville: "Lyon", cp: "69002", numerodepartement: "69", tribunal: "Greffe du tribunal de commerce de Lyon",
  listepersonnes: JSON.stringify({ personne }),
  listeetablissements: JSON.stringify({ etablissement: { activite: activite, origineFonds: "Création" } }),
  acte: JSON.stringify({ creation: { dateImmatriculation: "2026-12-15", dateCommencementActivite: "2026-12-01" } }),
  url_complete: `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${id}`,
})
const NOTICES = [
  notice("A1", "LEXIA LABS", "Conception de logiciels d'intelligence artificielle générative pour les juristes.",
    { typePersonne: "pm", denomination: "LEXIA LABS", formeJuridique: "Société par actions simplifiée", capital: { montantCapital: "10000" } }),
  notice("A2", "DUPONT Jean", "Conseil en intelligence artificielle.", { typePersonne: "pp", nom: "Dupont", prenom: "Jean" }),
]

test("BODACC: query asks for creation notices with AI phrases since a date", () => {
  const q = creationQuery("2026-12-01")
  assert.match(q, /^familleavis="creation" AND dateparution>=date'2026-12-01' AND \(/)
  assert.match(q, /"intelligence artificielle" OR /)
})

test("BODACC connector: companies only, never a sole trader's name", async () => {
  const urls = []
  const fetchImpl = async (url) => { urls.push(url); return json({ total_count: 2, results: NOTICES }) }
  const { items, cursor } = await bodaccCreationsAdapter.fetchItems(fetchImpl, null)
  assert.equal(items.length, 1)
  assert.equal(isCompanyNotice(items[0]), true)
  assert.equal(cursor.lastSeen, "2026-12-20")
  assert.ok(!JSON.stringify(items).includes("Dupont"))

  const item = bodaccCreationsAdapter.normalize(items[0])
  assert.equal(item.externalId, "A1")
  assert.equal(item.payload.siren, "912345678")
  assert.equal(item.payload.legal_form, "Société par actions simplifiée")
  assert.equal(item.payload.registered, "2026-12-15")
  assert.equal(item.eventDate, "2026-12-20")
  const c = bodaccCreationsAdapter.toCandidate(item)
  assert.equal(c.kind, "company")
  assert.equal(c.firstEvidenceDate, "2026-12-15")
  assert.deepEqual(c.subjects[0].identifiers, { siren: "912345678" })

  // The next read starts a few days before the last notice seen.
  await bodaccCreationsAdapter.fetchItems(fetchImpl, cursor)
  assert.match(decodeURIComponent(urls.at(-1)), /dateparution>=date'2026-12-16'/)
})

test("BODACC run: an AI company becomes a staff-only candidate", async () => {
  const db = fakeSupabase(seed("bodacc-ai-creations"), { rpc })
  const before = snapshot(db.tables)
  const s = await runSource(db.client, "bodacc-ai-creations", { kind: "backfill", fetchImpl: async () => json({ results: NOTICES }), sleep: noSleep })
  assert.equal(s.candidatesCreated, 1)
  assert.equal(snapshot(db.tables), before)
})

test("BODACC: consultancies are flagged, product companies are not", () => {
  assert.equal(looksLikeServices("Conseil et formation en intelligence artificielle"), true)
  assert.equal(looksLikeServices("Édition de logiciels d'intelligence artificielle en mode SaaS"), false)
  const c = bodaccCreationsAdapter.toCandidate(bodaccCreationsAdapter.normalize(NOTICES[0]))
  assert.doesNotMatch(c.whySurfaced, /consulting/)
})

test("ANR: foreign partners of European calls are left out", async () => {
  PARTNERS.push(partner(AI_CODE, 3, "Deepsight GmbH", "PME (petite et moyenne entreprise)", { "Projet.Partenaire.Adresse.Ville": null, "Projet.Partenaire.Adresse.Pays": null }))
  const { items } = await anrAdapter.fetchItems(anrFetch(), null)
  PARTNERS.pop()
  assert.deepEqual(items.map((i) => i["Projet.Partenaire.Nom_organisme"]), ["NEURALDOC"])
})
