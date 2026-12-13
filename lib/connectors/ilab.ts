// i-Lab national competition for innovative technology startups (Ministry of
// Higher Education and Research, run with Bpifrance since 1999). Two kinds of
// laureate: "en émergence" (a project, no company yet) and
// "création-développement" (a company created recently, usually with a SIREN).
// Licence Ouverte 2.0. About 4,000 rows since 1999, about 70 a year.
//
// Only editions from FROM_YEAR on are read: older laureates are already in the
// Navigator database (imported in 2026 from the same dataset) and are not
// early signals any more.
import {
  clean, cleanText, compact, fetchOdsCsv, odsTablePage, parseList, siren, slugPart, website,
} from "@/lib/connectors/ods"
import type { CandidateDraft, FetchLike, NormalizedItem, SourceAdapter, SubjectDraft } from "@/lib/connectors/types"

export const ILAB_DATASET = "fr-esr-laureats-concours-national-i-lab"
export const ILAB_FROM_YEAR = 2020

/** Columns kept. Gender (genre), e-mail and the Bpifrance file number are left out on purpose. */
const KEEP = [
  "annee_de_concours", "identifiant", "type_de_candidature", "grand_prix", "jury", "deja_laureat_en",
  "projet", "moto", "resume", "domaine_technologique", "region", "id_region",
  "prenom_du_candidat", "nom_du_laureat", "idref", "lienc_vers_scanr",
  "libelle_entreprise", "ndeg_siren", "ndeg_siret", "site_web_entreprise",
  "id_de_l_unite_de_recherche_liee_au_projet", "unite_de_recherche_liee_au_projet", "sigle_de_l_unite_de_recherche_liee_au_projet",
  "id_de_la_structure_liee_au_projet", "structure_liee_au_projet",
] as const
const LONG_TEXT = new Set(["resume", "moto"])

const person = (p: Record<string, string | undefined>) =>
  [clean(p.prenom_du_candidat), clean(p.nom_du_laureat)].filter(Boolean).join(" ")

const isEmerging = (type: string | undefined) => /mergence/i.test(type ?? "")

export const ilabAdapter: SourceAdapter = {
  slug: "esr-ilab",
  checkEveryDays: 7,

  async fetchItems(fetchImpl: FetchLike) {
    const all = await fetchOdsCsv(fetchImpl, ILAB_DATASET, "i-Lab", ["annee_de_concours", "nom_du_laureat", "projet"])
    const items = all.filter((r) => Number.parseInt(clean(r.annee_de_concours), 10) >= ILAB_FROM_YEAR)
    return { items, cursor: { rows: all.length, read: items.length, fromYear: ILAB_FROM_YEAR } }
  },

  normalize(raw) {
    const payload: Record<string, string> = {}
    for (const k of KEEP) {
      const v = LONG_TEXT.has(k) ? cleanText(raw[k]) : clean(raw[k])
      if (v && !/^non disponible$/i.test(v)) payload[k] = v
    }
    const year = Number.parseInt(payload.annee_de_concours ?? "", 10)
    const name = person(payload)
    const project = payload.projet || payload.libelle_entreprise || ""
    if (!Number.isFinite(year) || !name || !project) {
      throw new Error("missing year, project or laureate name")
    }
    // The competition's own file id is the most stable key; names can be corrected.
    const id = payload.identifiant ? slugPart(payload.identifiant) : `${slugPart(project)}:${slugPart(name)}`
    return {
      externalId: `${year}:${id}`,
      url: `${odsTablePage(ILAB_DATASET)}?q=${encodeURIComponent(payload.projet || payload.libelle_entreprise || name)}`,
      title: `${project} (i-Lab ${year})`,
      payload,
      eventDate: null,      // only the competition year is published
      editionYear: year,
      publishedAt: null,
    }
  },

  looseKey(raw) {
    const year = Number.parseInt(clean(raw.annee_de_concours), 10)
    const name = person(raw)
    return Number.isFinite(year) && name ? `${year}:${slugPart(name)}` : null
  },

  toCandidate(item: NormalizedItem): CandidateDraft {
    const p = item.payload as Record<string, string | undefined>
    const year = item.editionYear
    const project = p.projet || p.libelle_entreprise!
    const company = p.libelle_entreprise ?? null
    const sirenNo = siren(p.ndeg_siren) ?? siren(p.ndeg_siret)
    const emerging = isEmerging(p.type_de_candidature)
    const hasCompany = !!company || !!sirenNo
    const result = p.grand_prix ? "Grand Prix" : "Lauréat"
    const labs = parseList(p.unite_de_recherche_liee_au_projet)
    const labIds = parseList(p.id_de_l_unite_de_recherche_liee_au_projet)
    const labAcronyms = parseList(p.sigle_de_l_unite_de_recherche_liee_au_projet)
    const structures = parseList(p.structure_liee_au_projet)
    const structureIds = parseList(p.id_de_la_structure_liee_au_projet)

    const subjects: SubjectDraft[] = [{
      role: "person",
      name: person(p),
      affiliation: company ?? labs[0] ?? null,
      identifiers: compact({ idref: p.idref }),
    }]
    if (hasCompany) {
      subjects.push({
        role: "company",
        name: company ?? project,
        affiliation: null,
        identifiers: compact({ siren: sirenNo, website: website(p.site_web_entreprise) }),
      })
    }
    labs.slice(0, 4).forEach((lab, i) => {
      const acronym = labs.length === labAcronyms.length ? labAcronyms[i] : undefined
      subjects.push({
        role: "lab",
        name: acronym && !lab.includes(acronym) ? `${lab} (${acronym})` : lab,
        affiliation: null,
        identifiers: compact({ rnsr: labs.length === labIds.length ? labIds[i] : undefined }),
      })
    })
    structures.slice(0, 4).forEach((s, i) => {
      subjects.push({
        role: "institution",
        name: s,
        affiliation: null,
        identifiers: compact({ uai: structures.length === structureIds.length ? structureIds[i] : undefined }),
      })
    })

    const kindNote = emerging ? "project not yet a company (en émergence)" : "company being created or developed"
    return {
      sourceKey: `esr-ilab:${item.externalId}`,
      kind: hasCompany ? "company" : "project",
      title: company && company.toLowerCase() !== project.toLowerCase() ? `${project} (${company})` : project,
      summary: p.moto ?? p.resume ?? null,
      relevanceText: [project, company, p.moto, p.resume, p.domaine_technologique].filter(Boolean).join("\n"),
      whySurfaced: `i-Lab ${year} laureate (${result}), ${kindNote}${p.domaine_technologique ? `, field: ${p.domaine_technologique}` : ""}${sirenNo ? `, SIREN ${sirenNo}` : ""}.`,
      evidenceFamily: `esr-ilab:${item.externalId}`,
      evidenceConfidence: 0.9,   // official government dataset
      firstEvidenceDate: null,
      project: {
        name: project,
        summary: p.resume ?? p.moto ?? null,
        sector: p.domaine_technologique ?? null,
        commercializationStatus: hasCompany ? "incorporated" : "awarded",
      },
      award: {
        awardType: "competition",
        title: `i-Lab ${year ?? ""}`.trim(),
        programName: "i-Lab",
        programSlug: "i-lab",
        category: [result, p.type_de_candidature].filter(Boolean).join(" · "),
        editionYear: year,
        awardDate: null,
        funderName: "Bpifrance / Ministère de l'Enseignement supérieur et de la Recherche",
      },
      subjects,
    }
  },
}
