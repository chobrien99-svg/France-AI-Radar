// ANR research grants (Agence nationale de la recherche, dataset ANR_01 on
// data.gouv.fr): every funded project since 2010 with its partners. Read here
// for one signal: a small company (PME, which is how startups are listed)
// named as a partner in an AI research project. That is public money, a lab
// collaboration and usually a named scientific lead, often before any press.
// Licence Ouverte 2.0. Updated a few times a year.
//
// Only projects decided in the current and previous year are read; the AI
// relevance check runs on the project's title and abstract.
import { compact, clean, cleanText, slugPart } from "@/lib/connectors/ods"
import { datasetPage, findResource, tabularRows } from "@/lib/connectors/datagouv"
import { hasClearAiTerm } from "@/lib/detection/relevance"
import type { CandidateDraft, FetchLike, NormalizedItem, SourceAdapter, SubjectDraft } from "@/lib/connectors/types"

export const ANR_DATASET = "60ca2086030c7b7e52e2c02e"
const PROJECTS_FILE = /depuis-2010.*-projets\.csv$/i
const PARTNERS_FILE = /depuis-2010.*-partenaires\.csv$/i

// Column names of the two files (as the publisher writes them).
const P = {
  code: "Projet.Code_Decision",
  edition: "AAP.Edition",
  acronym: "Projet.Acronyme",
  titleFr: "Projet.Titre.Francais",
  titleEn: "Projet.Titre.Anglais",
  abstractFr: "Projet.Resume.Francais",
  abstractEn: "Projet.Resume.Anglais",
  programme: "Projet.Programme.Acronyme",
  programmeAlt: "Programme.Acronyme",
  total: "Projet.Montant.AF.Aide_allouee.ANR",
  start: "Projet.T0 scientifique",
  doi: "Projet.DOI",
} as const
const R = {
  projectCode: "Projet.Code_Decision",
  partnerCode: "Projet.Partenaire.Code_Decision",
  coordinator: "Projet.Partenaire.Est_coordinateur",
  name: "Projet.Partenaire.Nom_organisme",
  category: "Projet.Partenaire.Categorie_organisme",
  rnsr: "Projet.Partenaire.Code_RNSR",
  leadLast: "Projet.Partenaire.Responsable_scientifique.Nom",
  leadFirst: "Projet.Partenaire.Responsable_scientifique.Prenom",
  orcid: "Projet.Partenaire.Responsable_scientifique.ORCID",
  city: "Projet.Partenaire.Adresse.Ville",
  region: "Projet.Partenaire.Adresse.Region",
  country: "Projet.Partenaire.Adresse.Pays",
  aid: "Projet.Partenaire.Aide_allouee.ANR",
} as const

/** ANR-26-TSIA-0011 → 2026. */
export function decisionYear(code: string | undefined): number | null {
  const m = /^ANR-(\d{2})-/i.exec(clean(code))
  return m ? 2000 + Number(m[1]) : null
}

const euros = (v: string | undefined) => {
  const n = Number.parseFloat(clean(v).replace(/\s/g, "").replace(",", "."))
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

const titleCase = (s: string) =>
  s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s

/** Lab partners of the same project, for context (first few). */
type LabPartner = { name: string; rnsr: string | null; coordinator: boolean }
const MAX_LAB_LOOKUPS = 120

export const anrAdapter: SourceAdapter = {
  slug: "anr-projects",
  // Updated a few times a year: a weekly check is plenty.
  checkEveryDays: 7,

  async fetchItems(fetchImpl: FetchLike) {
    const thisYear = new Date().getUTCFullYear()
    const years = [thisYear, thisYear - 1]
    const [projectsId, partnersId] = await Promise.all([
      findResource(fetchImpl, ANR_DATASET, PROJECTS_FILE, "ANR projects"),
      findResource(fetchImpl, ANR_DATASET, PARTNERS_FILE, "ANR partners"),
    ])

    // Small-company partners of recent projects (a few hundred rows a year).
    const smes: Record<string, string>[] = []
    for (const y of years) {
      smes.push(...await tabularRows(fetchImpl, partnersId, {
        [`${R.projectCode}__contains`]: `ANR-${String(y % 100).padStart(2, "0")}-`,
        [`${R.category}__contains`]: "PME",
      }, "ANR partners", { required: [R.projectCode, R.partnerCode, R.name, R.category] }))
    }
    const codes = new Set(smes.map((r) => clean(r[R.projectCode])))

    // Title and abstract of each of those projects.
    const projects = new Map<string, Record<string, string>>()
    for (const y of years) {
      for (const p of await tabularRows(fetchImpl, projectsId, { [`${P.edition}__exact`]: String(y) }, "ANR projects",
        { required: [P.code, P.titleFr] })) {
        const code = clean(p[P.code])
        if (codes.has(code)) projects.set(code, p)
      }
    }
    // A project filed under another call year: look it up directly (few).
    for (const code of [...codes].filter((c) => !projects.has(c)).slice(0, 50)) {
      const [p] = await tabularRows(fetchImpl, projectsId, { [`${P.code}__exact`]: code }, "ANR projects", { maxPages: 1 })
      if (p) projects.set(code, p)
    }

    // Only projects that name AI outright go further ("optimisation" or
    // "simulation" alone are everyday words in research abstracts), so only
    // their lab partners are looked up.
    const aiCodes = [...projects.entries()]
      .filter(([, p]) => hasClearAiTerm([p[P.titleFr], p[P.titleEn], p[P.abstractFr], p[P.abstractEn]].join("\n")))
      .map(([code]) => code)
    const labsByProject = new Map<string, LabPartner[]>()
    for (let i = 0; i < aiCodes.length && i < MAX_LAB_LOOKUPS; i += 5) {
      await Promise.all(aiCodes.slice(i, i + 5).map(async (code) => {
        const rows = await tabularRows(fetchImpl, partnersId, { [`${R.projectCode}__exact`]: code }, "ANR partners", { maxPages: 1 })
        labsByProject.set(code, rows
          .filter((r) => !/entreprise|PME/i.test(r[R.category] ?? ""))
          .map((r) => ({ name: clean(r[R.name]), rnsr: clean(r[R.rnsr]) || null, coordinator: /^true$/i.test(clean(r[R.coordinator])) })))
      }))
    }
    const aiSet = new Set(aiCodes)

    // French companies only: foreign partners of European calls are not Radar's beat.
    const inFrance = (r: Record<string, string>) => /^france$/i.test(clean(r[R.country])) || (!clean(r[R.country]) && !!clean(r[R.city]) && !/\b(GmbH|Ltd|S\.?r\.?l|B\.?V|AG|Oy|AB)\b\.?$/i.test(clean(r[R.name])))
    const items = smes.filter((r) => aiSet.has(clean(r[R.projectCode])) && inFrance(r)).map((r) => {
      const code = clean(r[R.projectCode])
      const p = projects.get(code) ?? {}
      const labs = (labsByProject.get(code) ?? []).sort((a, b) => Number(b.coordinator) - Number(a.coordinator)).slice(0, 4)
      return {
        ...r,
        [P.edition]: p[P.edition] ?? "",
        [P.acronym]: p[P.acronym] ?? r[P.acronym] ?? "",
        [P.titleFr]: p[P.titleFr] ?? "",
        [P.titleEn]: p[P.titleEn] ?? "",
        [P.abstractFr]: p[P.abstractFr] ?? "",
        [P.abstractEn]: p[P.abstractEn] ?? "",
        programme: p[P.programmeAlt] ?? p[P.programme] ?? "",
        [P.total]: p[P.total] ?? "",
        [P.start]: p[P.start] ?? "",
        [P.doi]: p[P.doi] ?? "",
        labs: JSON.stringify(labs),
      }
    })
    return { items, cursor: { years, smallCompanyRows: smes.length, projects: projects.size, aiProjects: aiCodes.length, read: items.length } }
  },

  normalize(raw) {
    const partnerCode = clean(raw[R.partnerCode])
    const projectCode = clean(raw[R.projectCode])
    const company = clean(raw[R.name])
    if (!partnerCode || !projectCode || !company) throw new Error("missing partner code, project code or company name")
    const title = clean(raw[P.titleEn]) || clean(raw[P.titleFr])
    if (!title) throw new Error("project title not found (project file not matched)")
    const payload: Record<string, string> = {}
    for (const [k, v] of Object.entries(raw)) {
      const value = /Resume/.test(k) ? cleanText(v) : clean(v)
      if (value) payload[k] = value
    }
    const year = decisionYear(projectCode)
    const acronym = clean(raw[P.acronym])
    const doi = clean(raw[P.doi])
    return {
      externalId: partnerCode,
      url: doi ? `https://doi.org/${doi}` : `https://anr.fr/Projet-${projectCode}`,
      title: `${titleCase(company)}: ${acronym || title} (ANR ${year ?? ""})`.replace(/ \(ANR \)$/, ""),
      payload,
      eventDate: /^\d{4}-\d{2}-\d{2}$/.test(clean(raw[P.start])) ? clean(raw[P.start]) : null,
      editionYear: year,
      publishedAt: null,
    }
  },

  looseKey(raw) {
    const code = clean(raw[R.projectCode])
    const company = clean(raw[R.name])
    return code && company ? `${code}:${slugPart(company)}` : null
  },

  toCandidate(item: NormalizedItem): CandidateDraft {
    const p = item.payload as Record<string, string | undefined>
    const company = titleCase(p[R.name]!)
    const projectCode = p[R.projectCode]!
    const acronym = p[P.acronym] ?? null
    const title = p[P.titleEn] ?? p[P.titleFr]!
    const aid = euros(p[R.aid])
    const total = euros(p[P.total])
    const lead = [clean(p[R.leadFirst]), titleCase(clean(p[R.leadLast]))].filter(Boolean).join(" ")
    let labs: LabPartner[] = []
    try { labs = JSON.parse(p.labs ?? "[]") as LabPartner[] } catch { labs = [] }

    const subjects: SubjectDraft[] = [{
      role: "company",
      name: company,
      affiliation: [p[R.city] && titleCase(p[R.city]!), p[R.country]].filter(Boolean).join(", ") || null,
      identifiers: {},
    }]
    if (lead) {
      subjects.push({ role: "person", name: lead, affiliation: company, identifiers: compact({ orcid: p[R.orcid] }) })
    }
    for (const lab of labs) {
      subjects.push({ role: "lab", name: lab.name, affiliation: null, identifiers: compact({ rnsr: lab.rnsr }) })
    }

    const money = aid ? `€${aid.toLocaleString("en-GB")} to ${company}` : null
    const coordinator = /^true$/i.test(p[R.coordinator] ?? "")
    return {
      sourceKey: `anr-projects:${item.externalId}`,
      kind: "company",
      title: `${company}: ${acronym ? `${acronym}, ` : ""}${title}`,
      summary: p[P.abstractEn] ?? p[P.abstractFr] ?? null,
      relevanceText: [p[P.titleFr], p[P.titleEn], p[P.abstractFr], p[P.abstractEn]].filter(Boolean).join("\n"),
      whySurfaced: `Small company ${coordinator ? "coordinating" : "partnering in"} an ANR research project (${projectCode}${p.programme ? `, programme ${p.programme}` : ""})${money ? `, ${money}` : ""}${total ? ` of €${total.toLocaleString("en-GB")} in total` : ""}${labs[0] ? `, with ${labs[0].name}` : ""}.`,
      evidenceFamily: `anr-projects:${projectCode}`,
      evidenceConfidence: 0.9,   // official funder dataset
      firstEvidenceDate: item.eventDate,
      project: {
        name: acronym ? `${acronym}: ${title}` : title,
        summary: p[P.abstractEn] ?? p[P.abstractFr] ?? null,
        sector: p.programme ?? null,
        commercializationStatus: "research",
      },
      award: {
        awardType: "grant",
        title: `ANR ${projectCode}`,
        programName: "ANR",
        programSlug: null,
        category: p.programme ?? null,
        editionYear: item.editionYear,
        awardDate: item.eventDate,
        funderName: "Agence nationale de la recherche (ANR)",
        amountEur: aid,
      },
      subjects,
    }
  },
}

export const anrDatasetPage = datasetPage(ANR_DATASET)
