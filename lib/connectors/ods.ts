// Shared helpers for the Ministry of Higher Education and Research's open-data
// portal (Opendatasoft): the i-Lab and i-Nov connectors read their CSV exports.
import { parseCsv } from "@/lib/connectors/csv"
import type { FetchLike } from "@/lib/connectors/types"

const PORTAL = "https://data.enseignementsup-recherche.gouv.fr"

/** Full CSV export with the portal's own field names (e.g. annee_de_concours), ";"-separated. */
export const odsExportUrl = (dataset: string) =>
  `${PORTAL}/api/explore/v2.1/catalog/datasets/${dataset}/exports/csv?delimiter=%3B`

export const odsTablePage = (dataset: string) => `${PORTAL}/explore/dataset/${dataset}/table/`

/**
 * Downloads a whole dataset and checks the columns the connector relies on are
 * still there, so a publisher's change of format fails loudly instead of
 * quietly storing empty items.
 */
export async function fetchOdsCsv(fetchImpl: FetchLike, dataset: string, label: string, required: string[]) {
  const res = await fetchImpl(odsExportUrl(dataset), { headers: { Accept: "text/csv" } })
  if (!res.ok) throw new Error(`${label} export answered ${res.status}`)
  const items = parseCsv(await res.text())
  if (items.length === 0) throw new Error(`${label} export was empty`)
  const missing = required.filter((k) => !(k in items[0]))
  if (missing.length) {
    throw new Error(`${label} export columns changed (missing ${missing.join(", ")}): ${Object.keys(items[0]).slice(0, 8).join(", ")}…`)
  }
  return items
}

export const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "")

/** Like clean() but keeps paragraph breaks (for long summaries). */
export const cleanText = (v: unknown) =>
  typeof v === "string" ? v.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim() : ""

export const slugPart = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

export function compact(o: Record<string, string | undefined | null>): Record<string, string> {
  return Object.fromEntries(Object.entries(o).filter((e): e is [string, string] => !!e[1]))
}

/**
 * Multi-valued fields come as "['A', 'B']", "A;B" or "A, B" depending on the
 * export. Returns the separate values.
 */
export function parseList(v: string | undefined): string[] {
  const s = clean(v)
  if (!s) return []
  if (s.startsWith("[") && s.endsWith("]")) {
    return s.slice(1, -1).split(/['"]\s*,\s*['"]/).map((x) => x.replace(/^['"]|['"]$/g, "").trim()).filter(Boolean)
  }
  return s.split(/\s*[;|]\s*/).map((x) => x.trim()).filter(Boolean)
}

/** A 9-digit SIREN, or null. Also accepts a 14-digit SIRET and keeps its first 9 digits. */
export function siren(v: string | undefined): string | null {
  const digits = clean(v).replace(/\s/g, "")
  if (/^\d{9}$/.test(digits)) return digits
  if (/^\d{14}$/.test(digits)) return digits.slice(0, 9)
  return null
}

/** Website as https://host/…, or null. */
export function website(v: string | undefined): string | null {
  const s = clean(v)
  if (!s || /^non\b/i.test(s)) return null
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(withScheme)
    return u.hostname.includes(".") ? u.toString() : null
  } catch {
    return null
  }
}
