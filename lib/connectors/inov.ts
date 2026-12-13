// i-Nov innovation competition (France 2030, run by Bpifrance and ADEME):
// innovation projects of startups and SMEs, funded in "waves" (vagues) several
// times a year. Every laureate is an existing company, so candidates here are
// companies, not pre-company projects. Licence Ouverte 2.0. About 750 rows
// since 2018.
//
// Only waves published from FROM_YEAR on are read (older laureates are already
// in the Navigator database). Note: the publisher's SIREN column is wrong for
// some rows (the Navigator found about 30 in 2026), so a SIREN match is only a
// suggestion: check the company name.
import {
  clean, cleanText, compact, fetchOdsCsv, odsTablePage, siren, slugPart,
} from "@/lib/connectors/ods"
import type { CandidateDraft, FetchLike, NormalizedItem, SourceAdapter, SubjectDraft } from "@/lib/connectors/types"

export const INOV_DATASET = "fr-esr-laureats-concours-i-nov"
export const INOV_FROM_YEAR = 2020

const KEEP = [
  "vague", "datepublication", "thematique", "projet", "moto", "projetresume",
  "entreprise", "siren", "entrepriseresume", "montantprojet", "subvention",
  "com_nom", "dep_nom", "reg_nom",
] as const
const LONG_TEXT = new Set(["projetresume", "entrepriseresume", "moto"])

const yearOf = (date: string | undefined) => {
  const m = /^(\d{4})/.exec(clean(date))
  return m ? Number(m[1]) : NaN
}

/** "Vague 12" → "12". */
const waveNo = (v: string | undefined) => /(\d+)/.exec(clean(v))?.[1] ?? null

/** "197565.0" → 197565; anything else → null. */
const euros = (v: string | undefined) => {
  const n = Number.parseFloat(clean(v).replace(/\s/g, "").replace(",", "."))
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

const fmtEuros = (n: number) => `€${n.toLocaleString("en-GB")}`

export const inovAdapter: SourceAdapter = {
  slug: "esr-inov",
  checkEveryDays: 7,

  async fetchItems(fetchImpl: FetchLike) {
    const all = await fetchOdsCsv(fetchImpl, INOV_DATASET, "i-Nov", ["entreprise", "projet", "datepublication", "vague"])
    const items = all.filter((r) => yearOf(r.datepublication) >= INOV_FROM_YEAR)
    return { items, cursor: { rows: all.length, read: items.length, fromYear: INOV_FROM_YEAR } }
  },

  normalize(raw) {
    const payload: Record<string, string> = {}
    for (const k of KEEP) {
      const v = LONG_TEXT.has(k) ? cleanText(raw[k]) : clean(raw[k])
      if (v) payload[k] = v
    }
    const year = yearOf(payload.datepublication)
    const wave = waveNo(payload.vague)
    const company = payload.entreprise ?? ""
    const project = payload.projet ?? ""
    if (!Number.isFinite(year) || !wave || !company || !project) {
      throw new Error("missing wave, publication date, company or project name")
    }
    return {
      // Wave + project + company: a company can win in several waves.
      externalId: `w${wave}:${slugPart(project)}:${slugPart(company)}`,
      url: `${odsTablePage(INOV_DATASET)}?q=${encodeURIComponent(project)}`,
      title: `${project} (${company}, i-Nov wave ${wave})`,
      payload,
      eventDate: null,      // the publication date is only a placeholder (1 January) in this dataset
      editionYear: year,
      publishedAt: null,
    }
  },

  looseKey(raw) {
    const wave = waveNo(raw.vague)
    const company = clean(raw.entreprise)
    return wave && company ? `w${wave}:${slugPart(company)}` : null
  },

  toCandidate(item: NormalizedItem): CandidateDraft {
    const p = item.payload as Record<string, string | undefined>
    const year = item.editionYear
    const wave = waveNo(p.vague)
    const company = p.entreprise!
    const project = p.projet!
    const sirenNo = siren(p.siren)
    const grant = euros(p.subvention)
    const total = euros(p.montantprojet)

    const subjects: SubjectDraft[] = [{
      role: "company",
      name: company,
      affiliation: [p.com_nom, p.reg_nom].filter(Boolean).join(", ") || null,
      identifiers: compact({ siren: sirenNo }),
    }]

    const money = [grant ? `${fmtEuros(grant)} grant` : null, total ? `${fmtEuros(total)} project` : null].filter(Boolean).join(" for a ")
    return {
      sourceKey: `esr-inov:${item.externalId}`,
      kind: "company",
      title: `${company}: ${project}`,
      summary: p.moto ?? p.projetresume ?? null,
      relevanceText: [project, p.moto, p.projetresume, p.entrepriseresume, p.thematique].filter(Boolean).join("\n"),
      whySurfaced: `i-Nov laureate, wave ${wave} (${year})${p.thematique ? `, theme: ${p.thematique}` : ""}${money ? `, ${money}` : ""}${sirenNo ? `, SIREN ${sirenNo} as published (sometimes wrong)` : ""}.`,
      evidenceFamily: `esr-inov:${item.externalId}`,
      evidenceConfidence: 0.9,   // official government dataset
      firstEvidenceDate: null,
      project: {
        name: project,
        summary: p.projetresume ?? p.moto ?? null,
        sector: p.thematique ?? null,
        commercializationStatus: "incorporated",
      },
      award: {
        awardType: "grant",
        title: `i-Nov wave ${wave ?? "?"} (${year})`,
        programName: "i-Nov",
        programSlug: "i-nov",
        category: p.thematique ?? null,
        editionYear: year,
        awardDate: null,
        funderName: "Bpifrance / ADEME (France 2030)",
        amountEur: grant,
      },
      subjects,
    }
  },
}
