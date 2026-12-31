// Shared helpers for data.gouv.fr: find a dataset's current file, then read it
// page by page through the Tabular API (no need to download files of 100 MB+).
// Publishers replace files when they update a dataset, so files are looked up
// by title on every run rather than by a fixed id.
import type { FetchLike } from "@/lib/connectors/types"

const CATALOG = "https://www.data.gouv.fr/api/1/datasets"
const TABULAR = "https://tabular-api.data.gouv.fr/api/resources"
/** The Tabular API's largest page. */
const PAGE_SIZE = 50

type Resource = { id: string; title?: string; format?: string; last_modified?: string }

/** The id of the dataset's file whose title matches `title` (newest first if several). */
export async function findResource(fetchImpl: FetchLike, datasetId: string, title: RegExp, label: string): Promise<string> {
  const res = await fetchImpl(`${CATALOG}/${datasetId}/`, { headers: { Accept: "application/json" } })
  if (!res.ok) throw new Error(`${label}: data.gouv.fr catalogue answered ${res.status}`)
  const body = (await res.json()) as { resources?: Resource[] }
  const found = (body.resources ?? [])
    .filter((r) => title.test(r.title ?? ""))
    .sort((a, b) => (b.last_modified ?? "").localeCompare(a.last_modified ?? ""))
  if (!found[0]) {
    throw new Error(`${label}: no file matching ${title} in the dataset (files: ${(body.resources ?? []).map((r) => r.title).slice(0, 6).join(", ")})`)
  }
  return found[0].id
}

/**
 * Every row of a Tabular API file that passes `filters` (e.g.
 * { "AAP.Edition__greater": "2024" }), in the file's own order, up to
 * `maxPages` pages. Values come back as text, like a CSV row.
 */
export async function tabularRows(
  fetchImpl: FetchLike,
  resourceId: string,
  filters: Record<string, string>,
  label: string,
  opts: { maxPages?: number; required?: string[]; stopWhen?: (row: Record<string, string>) => boolean } = {},
): Promise<Record<string, string>[]> {
  const maxPages = opts.maxPages ?? 400
  const out: Record<string, string>[] = []
  for (let page = 1; page <= maxPages; page++) {
    const params = new URLSearchParams({ ...filters, page: String(page), page_size: String(PAGE_SIZE) })
    const res = await fetchImpl(`${TABULAR}/${resourceId}/data/?${params}`, { headers: { Accept: "application/json" } })
    if (!res.ok) throw new Error(`${label}: Tabular API answered ${res.status} (page ${page})`)
    const body = (await res.json()) as { data?: Record<string, unknown>[]; links?: { next?: string | null } }
    if (!Array.isArray(body.data)) throw new Error(`${label}: unexpected Tabular API reply (no data list)`)
    if (page === 1 && body.data[0] && opts.required) {
      const missing = opts.required.filter((k) => !(k in body.data![0]))
      if (missing.length) {
        throw new Error(`${label}: columns changed (missing ${missing.join(", ")}): ${Object.keys(body.data[0]).slice(0, 8).join(", ")}…`)
      }
    }
    let stop = false
    for (const r of body.data) {
      const row = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? "" : String(v)]))
      if (opts.stopWhen?.(row)) { stop = true; break }
      out.push(row)
    }
    if (stop || !body.links?.next || body.data.length < PAGE_SIZE) return out
  }
  throw new Error(`${label}: more than ${maxPages} pages, stopped to stay within time`)
}

export const datasetPage = (slugOrId: string) => `https://www.data.gouv.fr/datasets/${slugOrId}/`
