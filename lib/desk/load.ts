// Reads the three review queues and the health of the sources feeding them,
// for Admin › Signal desk. Read-only.
import type { SupabaseClient } from "@supabase/supabase-js"
import { companyItem, personItem, signalItem, type DeskItem } from "@/lib/desk/items"

type Row = Record<string, unknown>

/** At most this many per queue; the desk is a working list, not an archive. */
const PER_QUEUE = 200

export type SourceHealth = {
  name: string
  /** "ok", "problem" (last run had errors / failures in a row), "off" (switched off or not configured). */
  status: "ok" | "problem" | "off"
  detail: string
}

export type DeskData = {
  items: DeskItem[]
  counts: { signal: number; company: number; person: number }
  health: SourceHealth[]
  errors: string[]
}

const when = (iso: unknown) =>
  iso ? new Date(String(iso)).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }) : "never"

/** "esr-iphd:2025:…" → the source whose slug starts the key. */
function sourceFor(key: unknown, sources: Row[]): string | null {
  const k = String(key ?? "")
  const hit = sources.find((s) => s.slug && (k === s.slug || k.startsWith(`${s.slug}:`)))
  return hit ? String(hit.name) : null
}

export async function loadDesk(svc: SupabaseClient): Promise<DeskData> {
  const errors: string[] = []
  const [signals, leads, people, sources, lastRun, signalCount, leadCount, personCount] = await Promise.all([
    svc.from("signal_candidates")
      .select("id, source, source_url, source_name, raw_title, title, signal_type, strength, confidence, possible_duplicate_signal_id, created_at, organizations(name, slug)")
      .eq("status", "pending").order("created_at", { ascending: false }).limit(PER_QUEUE),
    svc.from("company_leads")
      .select("siren, name, brand, list_name, is_new_company, first_seen_at, city, naf_label, score, research")
      .eq("status", "new").order("first_seen_at", { ascending: false }).limit(PER_QUEUE),
    svc.from("detection_candidates")
      .select("id, source_key, state, title, summary, why_surfaced, ai_relevance, is_backfill, founder_stage, created_at, last_evidence_at, projects(brand_name)")
      .in("state", ["new", "under_review"]).order("last_evidence_at", { ascending: false, nullsFirst: false }).limit(PER_QUEUE),
    svc.from("detection_sources").select("slug, name, enabled, last_run_at, last_success_at, consecutive_failures").order("name"),
    svc.from("monitoring_runs").select("*").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    svc.from("signal_candidates").select("id", { count: "exact", head: true }).eq("status", "pending"),
    svc.from("company_leads").select("siren", { count: "exact", head: true }).eq("status", "new"),
    svc.from("detection_candidates").select("id", { count: "exact", head: true }).in("state", ["new", "under_review"]),
  ])

  for (const [label, res] of [["Signals", signals], ["To vet", leads], ["Candidates", people]] as const) {
    if (res.error) errors.push(`${label}: ${res.error.message}`)
  }
  const sourceRows = (sources.data ?? []) as Row[]

  const items: DeskItem[] = [
    ...((signals.data ?? []) as Row[]).map(signalItem),
    ...((leads.data ?? []) as Row[]).map(companyItem),
    ...((people.data ?? []) as Row[]).map((r) => personItem(r, sourceFor(r.source_key, sourceRows))),
  ]

  const health: SourceHealth[] = []
  const run = lastRun.data as Row | null
  if (run) {
    const runErrors = Array.isArray(run.errors) ? run.errors.length : 0
    health.push({
      name: "Nightly news and register check",
      status: !run.finished_at || runErrors ? "problem" : "ok",
      detail: `${when(run.started_at)}: ${run.orgs_checked ?? 0} startups, ${run.candidates_created ?? 0} drafts${runErrors ? `, ${runErrors} problem${runErrors === 1 ? "" : "s"}` : ""}${run.finished_at ? "" : ", did not finish"}`,
    })
  } else {
    health.push({ name: "Nightly news and register check", status: "off", detail: "no run recorded yet" })
  }
  health.push({
    name: "Claude API",
    status: process.env.ANTHROPIC_API_KEY ? "ok" : "off",
    detail: process.env.ANTHROPIC_API_KEY ? "key set" : "ANTHROPIC_API_KEY missing in Vercel",
  })
  health.push({
    name: "INPI register",
    status: process.env.INPI_MONITORING === "on" && process.env.INPI_USERNAME ? "ok" : "off",
    detail: process.env.INPI_MONITORING === "on" ? (process.env.INPI_USERNAME ? "switched on" : "INPI login missing") : "switched off (INPI_MONITORING)",
  })
  for (const s of sourceRows) {
    const failures = Number(s.consecutive_failures) || 0
    health.push({
      name: String(s.name),
      status: !s.enabled ? "off" : failures ? "problem" : "ok",
      detail: !s.enabled
        ? "switched off"
        : failures
          ? `${failures} failed read${failures === 1 ? "" : "s"} in a row; last success ${when(s.last_success_at)}`
          : `last read ${when(s.last_run_at)}`,
    })
  }

  return {
    items,
    counts: { signal: signalCount.count ?? 0, company: leadCount.count ?? 0, person: personCount.count ?? 0 },
    health,
    errors,
  }
}
