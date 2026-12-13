import { NextResponse, type NextRequest } from "next/server"
import { createServiceClient } from "@/lib/supabase/server"
import { ADAPTERS } from "@/lib/connectors/registry"
import { runSource } from "@/lib/connectors/run"
import { nextCheck, type ScheduledSource } from "@/lib/connectors/schedule"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300
const TOTAL_BUDGET_MS = 270_000

// Early Detection run, called every night (see vercel.json). Each source
// switched on in Admin › Sources is read when it is due: yearly award lists
// are checked weekly (the connector's checkEveryDays), and a source whose
// history import isn't finished is read every night until it is.
// Off unless EARLY_DETECTION_ENABLED=1 is set in Vercel, so deploying this
// code changes nothing until you decide.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (process.env.EARLY_DETECTION_ENABLED !== "1") {
    return NextResponse.json({ skipped: "EARLY_DETECTION_ENABLED is not set" })
  }

  try {
    const svc = await createServiceClient()
    const { data: sources, error } = await svc.from("detection_sources")
      .select("slug, last_success_at, history_complete").eq("enabled", true)
    if (error) throw new Error(error.message)
    const results: Record<string, unknown> = {}
    const now = new Date()
    const startedAt = Date.now()
    for (const src of (sources ?? []) as ScheduledSource[]) {
      const slug = src.slug
      if (!ADAPTERS[slug]) { results[slug] = { error: "no connector" }; continue }
      const next = nextCheck(src, ADAPTERS[slug].checkEveryDays ?? 1)
      if (next && next > now) { results[slug] = { skipped: `not due until ${next.toISOString().slice(0, 10)}` }; continue }
      // One request may last 5 minutes in all: a source that doesn't fit waits for tomorrow night.
      const left = TOTAL_BUDGET_MS - (Date.now() - startedAt)
      if (left < 60_000) { results[slug] = { skipped: "no time left tonight; read tomorrow" }; continue }
      try {
        const s = await runSource(svc, slug, { kind: "cron", budgetMs: left - 30_000 })
        results[slug] = { status: s.status, new: s.newRecords, changed: s.changedRecords, candidates: s.candidatesCreated, failed: s.failedRecords, leftForNextRun: s.leftForNextRun }
      } catch (err) {
        results[slug] = { error: err instanceof Error ? err.message : String(err) }
      }
    }
    return NextResponse.json({ sources: results })
  } catch (err) {
    console.error("[cron/ingest-sources] failed:", err)
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}

