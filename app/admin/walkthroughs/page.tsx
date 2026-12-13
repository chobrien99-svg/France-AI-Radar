import { requireAdmin } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { FOUNDER_QUALIFICATION, WORKFLOW } from "@/lib/walkthrough-request"

export const dynamic = "force-dynamic"

type Req = {
  id: string
  created_at: string
  full_name: string
  email: string
  host: string | null
  source: string | null
  firm: string | null
  role: string | null
  firm_type: string | null
  stages: string[]
  sectors: string | null
  current_sourcing: string | null
  first_call_trigger: string | null
  founder_qualification_interest: string | null
  workflow_interest: string | null
  availability: string | null
  notes: string | null
  user_id: string | null
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" })

/** Walkthrough requests and questionnaire answers, with a tally of the two product-idea questions. */
export default async function WalkthroughsAdminPage() {
  await requireAdmin()
  const svc = await createServiceClient()
  const { data, error } = await svc.from("onboarding_requests").select("*").order("created_at", { ascending: false }).limit(500)
  const rows = (data ?? []) as Req[]

  const tally = (key: "founder_qualification_interest" | "workflow_interest", options: readonly string[]) =>
    options.map((o) => [o, rows.filter((r) => r[key] === o).length] as const)

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-serif text-[24px] font-bold">Walkthroughs</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Requests and pre-call answers from /walkthrough. Bookings themselves are in each host&apos;s scheduling tool.
      </p>
      {error && (
        <p className="mt-4 border-l-2 border-l-destructive bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
          Couldn&apos;t read requests: {error.message}. Has the migration 20261213_first_call_prep_and_onboarding.sql been applied?
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {[
            ["Founder qualification calls?", tally("founder_qualification_interest", FOUNDER_QUALIFICATION)],
            ["Where should briefs end up?", tally("workflow_interest", WORKFLOW)],
          ].map(([title, counts]) => (
            <div key={title as string} className="border-l-2 border-l-primary bg-card px-4 py-3">
              <p className="text-[13px] font-semibold">{title as string}</p>
              {(counts as (readonly [string, number])[]).map(([o, n]) => (
                <p key={o} className="mt-1 flex justify-between text-[12.5px] text-muted-foreground"><span>{o}</span><span className="font-mono">{n}</span></p>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="mt-8 space-y-3">
        {rows.length === 0 && !error && <p className="text-[13px] text-muted-foreground">No requests yet.</p>}
        {rows.map((r) => (
          <details key={r.id} className="border border-border bg-card px-4 py-3">
            <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2">
              <span className="text-[14px] font-semibold">
                {r.full_name}
                <span className="font-normal text-muted-foreground"> · {[r.firm, r.firm_type].filter(Boolean).join(" · ") || r.email}</span>
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {day(r.created_at)}{r.host ? ` · ${r.host}` : ""}{r.source ? ` · via ${r.source}` : ""}{r.user_id ? " · has account" : ""}
              </span>
            </summary>
            <dl className="mt-3 grid grid-cols-[180px_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              {([
                ["Email", r.email],
                ["Role", r.role],
                ["Stages", r.stages?.join(", ")],
                ["Sectors", r.sectors],
                ["Finds companies today", r.current_sourcing],
                ["Worth a first call when", r.first_call_trigger],
                ["Founder qualification", r.founder_qualification_interest],
                ["Workflow", r.workflow_interest],
                ["Availability", r.availability],
                ["Notes", r.notes],
              ] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="whitespace-pre-wrap">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </div>
  )
}
