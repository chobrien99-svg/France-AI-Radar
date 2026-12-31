import Link from "next/link"
import { requireAdmin } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { loadDesk } from "@/lib/desk/load"
import { dayLabel, sortItems, type DeskItem, type DeskKind, type DeskSort } from "@/lib/desk/items"
import { DeskPaste } from "@/components/admin/desk-paste"
import { LeadActions } from "@/components/admin/lead-actions"

const KINDS: { value: DeskKind | "all"; label: string; hint: string }[] = [
  { value: "all", label: "Everything", hint: "" },
  { value: "signal", label: "News on Radar startups", hint: "Drafts from the nightly check and from pastes. Approve or edit them in Signals." },
  { value: "company", label: "New companies", hint: "From Pappers saved searches, pastes and SIRENs added by hand. Ignore, or add as a startup." },
  { value: "person", label: "Possible founders", hint: "People and lab projects from award lists (i-PhD, i-Lab, i-Nov). Triage them in Candidates." },
]

const KIND_BADGE: Record<DeskKind, { label: string; style: string }> = {
  signal: { label: "News", style: "bg-primary/10 text-primary" },
  company: { label: "Company", style: "bg-amber-500/15 text-amber-800" },
  person: { label: "Person", style: "bg-emerald-600/10 text-emerald-700" },
}

const HEALTH_STYLE = { ok: "bg-emerald-600", problem: "bg-destructive", off: "bg-muted-foreground/40" } as const

function priorityStyle(p: number | null) {
  if (p == null) return "bg-muted text-muted-foreground"
  if (p >= 70) return "bg-emerald-600 text-white"
  if (p >= 40) return "bg-amber-500 text-white"
  return "bg-muted text-muted-foreground"
}

export default async function SignalDeskPage({ searchParams }: { searchParams: Promise<{ kind?: string; sort?: string; source?: string }> }) {
  await requireAdmin()
  const params = await searchParams
  const kind = (KINDS.find((k) => k.value === params.kind)?.value ?? "all") as DeskKind | "all"
  const sort: DeskSort = params.sort === "priority" ? "priority" : "newest"
  const svc = await createServiceClient()
  const desk = await loadDesk(svc)

  const sources = [...new Set(desk.items.filter((i) => kind === "all" || i.kind === kind).map((i) => i.source))].sort()
  const source = params.source && sources.includes(params.source) ? params.source : null
  const items = sortItems(desk.items.filter((i) => (kind === "all" || i.kind === kind) && (!source || i.source === source)), sort)
  const total = desk.counts.signal + desk.counts.company + desk.counts.person
  const shown = items.slice(0, 300)

  const href = (p: { kind?: string; sort?: string; source?: string | null }) => {
    const q = new URLSearchParams()
    const k = p.kind ?? kind
    const s = p.sort ?? sort
    const src = p.source === undefined ? source : p.source
    if (k !== "all") q.set("kind", k)
    if (s !== "newest") q.set("sort", s)
    if (src) q.set("source", src)
    const qs = q.toString()
    return `/admin/desk${qs ? `?${qs}` : ""}`
  }

  // Group by day when newest first, so "what came in today" is one glance.
  const groups: { label: string; items: DeskItem[] }[] = []
  for (const it of shown) {
    const label = sort === "newest" ? dayLabel(it.at) : "Most promising first"
    const last = groups[groups.length - 1]
    if (last?.label === label) last.items.push(it)
    else groups.push({ label, items: [it] })
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Admin</p>
        <h1 className="mt-0.5 font-serif text-[24px] font-bold text-foreground">Signal desk</h1>
        <p className="mt-2 max-w-2xl text-[13px] text-muted-foreground">
          Everything waiting for you, from every source, in one list: news about Radar startups, newly found companies and
          possible founders. Paste anything else you receive (alert emails, the Claude scan, ChatGPT) in the box and Claude files it.
          Nothing here is public until you approve it.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-4">
        <CountCard label="News to review" value={desk.counts.signal} href={href({ kind: "signal", source: null })} />
        <CountCard label="Companies to vet" value={desk.counts.company} href={href({ kind: "company", source: null })} />
        <CountCard label="Possible founders" value={desk.counts.person} href={href({ kind: "person", source: null })} />
      </div>

      <details className="mb-6 bg-card p-4">
        <summary className="cursor-pointer text-[13px] font-medium text-foreground">
          Sources:{" "}
          {(["ok", "problem", "off"] as const).map((s) => {
            const n = desk.health.filter((h) => h.status === s).length
            return n ? <span key={s} className="mr-3 text-muted-foreground">{n} {s === "ok" ? "working" : s === "problem" ? "with problems" : "off"}</span> : null
          })}
        </summary>
        <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[12px] md:grid-cols-2">
          {desk.health.map((h) => (
            <li key={h.name} className="flex items-start gap-2">
              <span className={`mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ${HEALTH_STYLE[h.status]}`} />
              <span><span className="font-medium text-foreground">{h.name}</span> <span className="text-muted-foreground">· {h.detail}</span></span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12px] text-muted-foreground">
          Details: <Link href="/admin/signals" className="underline">nightly check log</Link> · <Link href="/admin/sources" className="underline">early-detection sources</Link>
        </p>
      </details>

      <div className="mb-8"><DeskPaste /></div>

      {desk.errors.length > 0 && (
        <p className="mb-4 border-l-2 border-l-destructive bg-card p-3 text-[12px] text-foreground">
          Some queues could not be read: {desk.errors.join("; ")}
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-1 border-b border-border">
        {KINDS.map((k) => (
          <Link key={k.value} href={href({ kind: k.value, source: null })}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium ${kind === k.value ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {k.label}
            <span className="ml-1 text-muted-foreground">({k.value === "all" ? total : desk.counts[k.value]})</span>
          </Link>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted-foreground">
        {KINDS.find((k) => k.value === kind)?.hint && <span>{KINDS.find((k) => k.value === kind)!.hint}</span>}
        <span className="ml-auto flex items-center gap-2">
          Order:
          <Link href={href({ sort: "newest" })} className={sort === "newest" ? "font-medium text-foreground" : "underline"}>newest</Link>
          <Link href={href({ sort: "priority" })} className={sort === "priority" ? "font-medium text-foreground" : "underline"}>most promising</Link>
        </span>
      </div>

      {sources.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-1.5 text-[12px]">
          <Link href={href({ source: null })} className={`px-2 py-0.5 ${!source ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>All sources</Link>
          {sources.map((s) => (
            <Link key={s} href={href({ source: s })} className={`px-2 py-0.5 ${source === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>{s}</Link>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Nothing waiting. Well done.</p>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</h2>
              <ul className="space-y-2">
                {g.items.map((it) => <DeskRow key={it.key} item={it} />)}
              </ul>
            </section>
          ))}
          {items.length > shown.length && (
            <p className="text-[12px] text-muted-foreground">Showing the first {shown.length} of {items.length}. Narrow by type or source to see the rest.</p>
          )}
        </div>
      )}
    </div>
  )
}

function CountCard({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="block border-l-2 border-l-primary bg-card p-4 transition-opacity hover:opacity-80">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-[26px] font-bold text-foreground">{value}</p>
    </Link>
  )
}

function DeskRow({ item }: { item: DeskItem }) {
  const badge = KIND_BADGE[item.kind]
  return (
    <li className="flex items-start justify-between gap-4 bg-card p-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className={`mt-0.5 inline-flex h-7 w-9 shrink-0 items-center justify-center text-[12px] font-bold ${priorityStyle(item.priority)}`}
          title="How promising it looks, out of 100 (each queue's own score)">
          {item.priority ?? "–"}
        </span>
        <div className="min-w-0">
          <p className="text-[14px] text-foreground">
            <span className={`mr-2 px-1.5 py-0.5 text-[11px] font-medium ${badge.style}`}>{badge.label}</span>
            <Link href={item.href} className="font-medium hover:underline">{item.title}</Link>
          </p>
          {item.detail && <p className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground">{item.detail}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>{item.source}</span>
            <span>· {new Date(item.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}</span>
            {item.badges.map((b) => <span key={b} className="bg-muted px-1.5 py-0.5">{b}</span>)}
            {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="underline">source</a>}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <div className="flex items-center gap-2">
          {item.draftHref && (
            <Link href={item.draftHref} className="border border-border px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-accent">Draft profile</Link>
          )}
          <Link href={item.href} className="border border-border px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-accent">
            {item.kind === "signal" ? "Review" : "Open"}
          </Link>
        </div>
        {item.kind === "company" && <LeadActions siren={item.id} status="new" />}
      </div>
    </li>
  )
}
