import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import type { Metadata } from "next"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { PUBLIC_STAGES, PUBLIC_STAGE_HINTS, PUBLIC_STAGE_LABELS, founderWatchAccess, loadFounderWatchCards, type PublicStage } from "@/lib/detection/founder-watch"
import { FounderWatchCard } from "@/components/founder-watch/card"

export const dynamic = "force-dynamic"
// Named private individuals: never in search engines.
export const metadata: Metadata = { title: "Founders to watch", robots: { index: false, follow: false } }

const paramOne = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function FoundersToWatchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/pricing")
  const { data: profile } = await supabase.from("profiles")
    .select("subscription_tier, subscription_status, trial_ends_at, is_admin").eq("id", user.id).single()

  const access = founderWatchAccess(profile)
  // Switched off: the page doesn't exist for anyone but admins.
  if (access === "none") notFound()

  const stageParam = paramOne(params.stage)
  const stage = PUBLIC_STAGES.includes(stageParam as PublicStage) ? (stageParam as PublicStage) : null
  const followingOnly = paramOne(params.following) === "1"
  const loaded = await loadFounderWatchCards(await createServiceClient(), {
    userId: user.id, stage, followingOnly: access !== "locked" && followingOnly,
  }).catch((err) => {
    console.error("[founders-to-watch] load failed:", err)
    return null
  })
  if (!loaded) {
    return (
      <div className="page-container" style={{ paddingTop: 48, paddingBottom: 48 }}>
        <p className="text-[13px] text-foreground">
          Founders to watch isn&rsquo;t available right now.
          {access === "preview" ? <> Admins: apply <code>supabase/migrations/20261231_founders_to_watch_listing.sql</code>.</> : null}
        </p>
      </div>
    )
  }
  const { cards, counts, followingCount } = loaded
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const href = (s: PublicStage | null, f = false) => `/database/founders-to-watch${s ? `?stage=${s}` : f ? "?following=1" : ""}`

  return (
    <div>
      <div className="r2-hero">
        <div className="page-container r2-hero-in">
          <div className="r2-eyebrow"><span className="bk" />The Radar · Database</div>
          <h1 className="r2-h1">Founders to watch</h1>
          <p className="r2-lede">
            AI projects in France whose people may be about to start a company, before it is registered or funded.
            Each stage is confirmed by Radar editors from dated public evidence.
          </p>
          <nav className="r2-tabs" aria-label="Database sections">
            <Link href="/database" className="r2-tab">Startups</Link>
            <Link href="/database?tab=founders" className="r2-tab">Founders</Link>
            <Link href="/database/founders-to-watch" className="r2-tab" aria-current="page">
              Founders to watch <span className="n">{total}</span>
            </Link>
          </nav>
        </div>
      </div>

      <div className="page-container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        {access === "preview" && (
          <p className="mb-5 border-l-2 border-l-destructive bg-card px-4 py-3 text-[13px] text-foreground">
            Admin preview. Subscribers can&rsquo;t see this page yet: it goes live when <code>FOUNDERS_TO_WATCH_PUBLIC=on</code> is set in Vercel.
            Cards appear here once an editor writes and lists them in{" "}
            <Link href="/admin/candidates?watch=all" className="underline">Admin › Founders to watch</Link>.
          </p>
        )}

        {access === "locked" ? (
          <div className="data-card max-w-2xl p-6">
            <p className="text-[15px] font-semibold text-foreground">{total} project{total === 1 ? "" : "s"} on Founders to watch</p>
            <p className="mt-2 text-[13px] text-foreground">
              Founders to watch is part of the Professional plan: see who is close to founding, the evidence behind each stage, and get an email when a project you follow moves.
            </p>
            <p className="mt-4"><Link href="/pricing" className="underline">See plans</Link></p>
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap gap-4 text-[13px]">
              <Link href={href(null)} className={!stage && !followingOnly ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}>All ({total})</Link>
              {PUBLIC_STAGES.map((s) => (
                <Link key={s} href={href(s)} title={PUBLIC_STAGE_HINTS[s]} className={stage === s ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}>
                  {PUBLIC_STAGE_LABELS[s]} ({counts[s]})
                </Link>
              ))}
              <Link href={href(null, true)} className={followingOnly ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}>Following ({followingCount})</Link>
            </div>

            {cards.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                {followingOnly ? "You aren't following any project yet. Click Follow on a card to get an email when it moves stage." : "No projects here yet."}
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {cards.map((c) => <FounderWatchCard key={c.id} card={c} canFollow />)}
              </div>
            )}

            <div className="mt-10 max-w-3xl space-y-2 text-[12px] text-muted-foreground">
              <p>
                <strong className="text-foreground">How stages work.</strong> Exploring: a public sign of testing a venture (an award, incubator or pitch competition).
                Building: working on the company, not yet registered. Company registered: a company now exists with them as an officer, and it may join the Radar.
                A project leaves this list when the evidence goes quiet.
              </p>
              <p>
                <strong className="text-foreground">What we show.</strong> Only professional facts from public sources, chosen and written by Radar editors. No contact details, and nothing collected from LinkedIn or other personal profiles.
                Featured here and want to be removed or corrected? Email <a href="mailto:chris@frenchtechjournal.com" className="underline">chris@frenchtechjournal.com</a> and we&rsquo;ll act quickly.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
