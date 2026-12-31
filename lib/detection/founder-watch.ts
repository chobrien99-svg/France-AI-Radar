// Founders to watch, subscriber side (built 31 Dec 2026, NOT switched on).
//
// An editor decides, card by card, what subscribers see about a watched
// project: a one-line description, the people and lab as they should appear,
// and the stage. The only other thing shown is the project's public award
// evidence (open-data award lists), each with a link to its source.
// Never shown: On the radar or Cooling candidates, staff notes, scores,
// unconfirmed matches, contact details, anything from LinkedIn.
//
// Nothing reaches subscribers until FOUNDERS_TO_WATCH_PUBLIC=on is set in
// Vercel. Until then admins see a preview at /database/founders-to-watch.
import type { SupabaseClient } from "@supabase/supabase-js"
import { SITE_URL, renderSimpleEmail, sendEmail } from "@/lib/email"
import { canAccessPremiumFields, hasActiveAccess } from "@/lib/subscription"
import { PUBLIC_STAGES, ReviewError, isPublicStage, type PublicStage } from "@/lib/detection/review"

type Row = Record<string, unknown>

export { PUBLIC_STAGES, isPublicStage, type PublicStage }

export const PUBLIC_STAGE_LABELS: Record<PublicStage, string> = {
  exploring: "Exploring",
  building: "Building",
  registered: "Company registered",
}

export const PUBLIC_STAGE_HINTS: Record<PublicStage, string> = {
  exploring: "Public sign of testing a venture: an award, incubator or pitch competition",
  building: "Working on the company, not registered yet",
  registered: "A company now exists with them as an officer",
}

/** The site-wide switch. Off unless Vercel has FOUNDERS_TO_WATCH_PUBLIC=on. */
export function founderWatchIsPublic(env: Record<string, string | undefined> = process.env): boolean {
  return (env.FOUNDERS_TO_WATCH_PUBLIC ?? "").trim().toLowerCase() === "on"
}

type Viewer = { subscription_tier?: string | null; subscription_status?: string | null; trial_ends_at?: string | null; is_admin?: boolean | null } | null

/**
 * What a signed-in user can do on the subscriber page.
 * "preview": admin while the switch is off. "full": Professional/Enterprise
 * (or admin). "locked": other paying users see the page exists but no names.
 * "none": not allowed (switch off, or no active plan).
 */
export function founderWatchAccess(profile: Viewer, isPublic = founderWatchIsPublic()): "preview" | "full" | "locked" | "none" {
  if (profile?.is_admin) return isPublic ? "full" : "preview"
  if (!isPublic || !hasActiveAccess(profile)) return "none"
  return canAccessPremiumFields(profile?.subscription_tier ?? "explorer") ? "full" : "locked"
}

// ------------------------------------------------------------------
// Editor: write and list (or withdraw) a card
// ------------------------------------------------------------------

export type ListingInput = { headline?: unknown; people?: unknown; lab?: unknown }

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")

/** Catches the obvious ways personal details could slip into the public text. */
export function listingProblems(text: string): string | null {
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) return "Remove the email address: contact details are never shown"
  // Any run of 9+ digits, with or without spaces, dots, dashes or a +country code.
  if (/(?:\+\s?)?(?:\(?\d\)?[\s.-]?){9,}/.test(text)) return "Remove the phone number: contact details are never shown"
  if (/linkedin\./i.test(text)) return "Remove the LinkedIn link: nothing from LinkedIn is shown to subscribers"
  return null
}

/**
 * Saves the card text and, with list=true, puts it on the subscriber list
 * (or with list=false takes it off). Only for candidates at a public stage.
 * Every change goes to the audit trail.
 */
export async function setListing(
  svc: SupabaseClient,
  candidateId: string,
  actorId: string,
  input: ListingInput & { list: boolean },
) {
  const { data: c, error } = await svc.from("detection_candidates")
    .select("id, state, founder_stage, listed_at, listing_headline, listing_people, listing_lab").eq("id", candidateId).maybeSingle()
  if (error) throw new Error(`Candidate: ${error.message}`)
  if (!c) throw new ReviewError("Candidate not found")
  const cand = c as Row

  const headline = clean(input.headline ?? cand.listing_headline, 140)
  const people = clean(input.people ?? cand.listing_people, 200)
  const lab = clean(input.lab ?? cand.listing_lab, 140)
  for (const t of [headline, people, lab]) {
    const problem = listingProblems(t)
    if (problem) throw new ReviewError(problem)
  }

  const wasListed = !!cand.listed_at
  let listedAt = (cand.listed_at ?? null) as string | null
  if (input.list) {
    if (!isPublicStage(cand.founder_stage)) {
      throw new ReviewError("Only Exploring, Building or Registered can be shown to subscribers. Set the stage first.")
    }
    if (!headline) throw new ReviewError("Write the one-line description subscribers will see")
    if (!people) throw new ReviewError("Write the people's names as subscribers should see them")
    if (!wasListed) listedAt = new Date().toISOString()
  } else {
    listedAt = null
  }

  const { error: upErr } = await svc.from("detection_candidates")
    .update({ listing_headline: headline || null, listing_people: people || null, listing_lab: lab || null, listed_at: listedAt })
    .eq("id", candidateId)
  if (upErr) throw new Error(`Listing update: ${upErr.message}`)

  const action = input.list ? (wasListed ? "updated" : "listed") : wasListed ? "withdrawn" : "draft_saved"
  const { error: logErr } = await svc.from("candidate_events").insert({
    candidate_id: candidateId, actor_id: actorId, action: "listing_changed", note: null,
    details: { change: action, headline, people, lab },
  })
  if (logErr) throw new Error(`Audit trail: ${logErr.message}`)
  return { listed: !!listedAt, change: action }
}

// ------------------------------------------------------------------
// Subscriber cards
// ------------------------------------------------------------------

export type EvidenceLine = { label: string; url: string | null }

export type FounderWatchCard = {
  id: string
  name: string
  headline: string
  people: string
  lab: string | null
  stage: PublicStage
  stageLabel: string
  stageSince: string | null
  evidence: EvidenceLine[]
  history: { stage: PublicStage; label: string; at: string }[]
  following: boolean
}

/**
 * Listed cards at a public stage, newest stage change first. Pass userId to
 * mark follows. previewId: the editor's preview of one card, listed or not.
 */
export async function loadFounderWatchCards(svc: SupabaseClient, opts: { userId?: string | null; stage?: PublicStage | null; followingOnly?: boolean; previewId?: string } = {}) {
  let q = svc.from("detection_candidates")
    .select("id, title, state, project_id, founder_stage, founder_stage_at, listed_at, listing_headline, listing_people, listing_lab")
    .in("founder_stage", [...PUBLIC_STAGES])
  if (opts.previewId) q = q.eq("id", opts.previewId)
  const { data, error } = await q
  if (error) throw new Error(`Founders to watch: ${error.message}`)
  let rows = ((data ?? []) as Row[]).filter((c) =>
    (opts.previewId || c.listed_at) && c.listing_headline && c.listing_people && !["rejected", "merged"].includes(c.state as string))

  const followed = new Set<string>()
  if (opts.userId) {
    const { data: f, error: fErr } = await svc.from("founder_watch_follows").select("candidate_id").eq("user_id", opts.userId)
    if (fErr) throw new Error(`Follows: ${fErr.message}`)
    for (const r of (f ?? []) as Row[]) followed.add(r.candidate_id as string)
  }
  const counts = Object.fromEntries(PUBLIC_STAGES.map((s) => [s, rows.filter((c) => c.founder_stage === s).length])) as Record<PublicStage, number>
  const followingCount = rows.filter((c) => followed.has(c.id as string)).length
  if (opts.stage) rows = rows.filter((c) => c.founder_stage === opts.stage)
  if (opts.followingOnly) rows = rows.filter((c) => followed.has(c.id as string))
  if (rows.length === 0) return { cards: [] as FounderWatchCard[], counts, followingCount }

  const ids = rows.map((c) => c.id as string)
  const projectIds = rows.map((c) => c.project_id).filter(Boolean) as string[]
  const [{ data: projects, error: pErr }, { data: awards, error: aErr }, { data: events, error: eErr }] = await Promise.all([
    projectIds.length ? svc.from("projects").select("id, name, brand_name").in("id", projectIds) : Promise.resolve({ data: [], error: null }),
    projectIds.length ? svc.from("awards").select("id, recipient_project_id, program_name, title, category, edition_year, source_record_id").in("recipient_project_id", projectIds) : Promise.resolve({ data: [], error: null }),
    svc.from("candidate_events").select("candidate_id, action, details, created_at").in("candidate_id", ids).eq("action", "stage_changed"),
  ])
  if (pErr) throw new Error(`Projects: ${pErr.message}`)
  if (aErr) throw new Error(`Awards: ${aErr.message}`)
  if (eErr) throw new Error(`History: ${eErr.message}`)

  const recordIds = [...new Set(((awards ?? []) as Row[]).map((a) => a.source_record_id).filter(Boolean))] as string[]
  const { data: records, error: rErr } = recordIds.length
    ? await svc.from("source_records").select("id, url").in("id", recordIds)
    : { data: [], error: null }
  if (rErr) throw new Error(`Sources: ${rErr.message}`)
  const urlOf = new Map(((records ?? []) as Row[]).map((r) => [r.id as string, (r.url as string | null) ?? null]))
  const projectOf = new Map(((projects ?? []) as Row[]).map((p) => [p.id as string, p]))

  const cards: FounderWatchCard[] = rows.map((c) => {
    const p = c.project_id ? projectOf.get(c.project_id as string) : undefined
    const stage = c.founder_stage as PublicStage
    const evidence = ((awards ?? []) as Row[])
      .filter((a) => a.recipient_project_id === c.project_id)
      .sort((a, b) => Number(b.edition_year ?? 0) - Number(a.edition_year ?? 0))
      .map((a) => ({
        label: [a.program_name ?? a.title, a.edition_year, a.category].filter(Boolean).join(" · "),
        url: a.source_record_id ? urlOf.get(a.source_record_id as string) ?? null : null,
      }))
    // Only forward moves into public stages, with dates: never the editor's note.
    const history = ((events ?? []) as Row[])
      .filter((e) => e.candidate_id === c.id && isPublicStage((e.details as Row | null)?.to_stage))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((e) => {
        const s = (e.details as Row).to_stage as PublicStage
        return { stage: s, label: PUBLIC_STAGE_LABELS[s], at: String(e.created_at) }
      })
    return {
      id: c.id as string,
      name: ((p?.brand_name as string) || (p?.name as string) || (c.title as string)),
      headline: c.listing_headline as string,
      people: c.listing_people as string,
      lab: (c.listing_lab as string | null) || null,
      stage,
      stageLabel: PUBLIC_STAGE_LABELS[stage],
      stageSince: (c.founder_stage_at as string | null) ?? null,
      evidence,
      history,
      following: followed.has(c.id as string),
    }
  })
  cards.sort((a, b) => String(b.stageSince ?? "").localeCompare(String(a.stageSince ?? "")))
  return { cards, counts, followingCount }
}

// ------------------------------------------------------------------
// Follow / unfollow
// ------------------------------------------------------------------

export async function setFollow(svc: SupabaseClient, userId: string, candidateId: string, follow: boolean) {
  if (!follow) {
    const { error } = await svc.from("founder_watch_follows").delete().eq("user_id", userId).eq("candidate_id", candidateId)
    if (error) throw new Error(`Unfollow: ${error.message}`)
    return { following: false }
  }
  const { data: c, error } = await svc.from("detection_candidates").select("id, founder_stage, listed_at, state").eq("id", candidateId).maybeSingle()
  if (error) throw new Error(`Candidate: ${error.message}`)
  const row = c as Row | null
  if (!row || !row.listed_at || !isPublicStage(row.founder_stage) || ["rejected", "merged"].includes(row.state as string)) {
    throw new ReviewError("This project isn't on Founders to watch")
  }
  const { error: insErr } = await svc.from("founder_watch_follows")
    .upsert({ user_id: userId, candidate_id: candidateId, created_at: new Date().toISOString() }, { onConflict: "user_id,candidate_id", ignoreDuplicates: true })
  if (insErr) throw new Error(`Follow: ${insErr.message}`)
  return { following: true }
}

// ------------------------------------------------------------------
// Daily email: stage moves on cards you follow
// ------------------------------------------------------------------

type AlertUser = { id: string; email: string | null; full_name: string | null; subscription_tier: string | null; subscription_status: string | null; trial_ends_at: string | null; is_admin: boolean | null }

/** Reads every row (Supabase returns at most 1,000 per request). */
async function allRows(label: string, build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const PAGE = 1000
  const out: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    if (error) throw new Error(`${label}: ${error.message}`)
    out.push(...((data ?? []) as Row[]))
    if (!data || data.length < PAGE) return out
  }
}

const shortDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

export function buildFounderWatchEmail(user: Pick<AlertUser, "full_name">, moves: { name: string; stage: PublicStage; at: string }[]) {
  const url = `${SITE_URL}/database/founders-to-watch?following=1`
  return {
    subject: moves.length === 1 ? `${moves[0].name} moved to ${PUBLIC_STAGE_LABELS[moves[0].stage]}` : `${moves.length} Founders to watch you follow moved stage`,
    ...renderSimpleEmail({
      name: user.full_name,
      paragraphs: [moves.length === 1 ? "A project you follow on Founders to watch has moved stage:" : "Projects you follow on Founders to watch have moved stage:"],
      sections: [{ heading: "Founders to watch", url, lines: moves.map((m) => `${m.name}: now ${PUBLIC_STAGE_LABELS[m.stage]} (${shortDate(m.at)})`) }],
      button: { label: "Open Founders to watch", url },
      note: "You're receiving this because you follow these projects. To stop, click \"Following\" on a card.",
    }),
  }
}

/**
 * Daily job: one email per follower listing stage moves (into a public stage)
 * on listed cards since they followed or were last told. Does nothing while
 * the switch is off.
 */
export async function sendFounderWatchAlerts(svc: SupabaseClient, isPublic = founderWatchIsPublic()) {
  const result = { users: 0, emails: 0, moves: 0, failed: 0, skipped: !isPublic }
  if (!isPublic) return result

  const list = await allRows("Follows", (from, to) =>
    svc.from("founder_watch_follows").select("user_id, candidate_id, created_at, last_notified_at").order("created_at").range(from, to))
  if (list.length === 0) return result
  // Only history newer than the oldest follow's cursor can be due.
  const oldest = list.map((f) => String(f.last_notified_at ?? f.created_at)).sort()[0]

  const candIds = [...new Set(list.map((f) => f.candidate_id as string))]
  const userIds = [...new Set(list.map((f) => f.user_id as string))]
  const [{ data: cands, error: cErr }, events, { data: profiles, error: uErr }] = await Promise.all([
    svc.from("detection_candidates").select("id, title, state, project_id, founder_stage, listed_at, listing_headline").in("id", candIds),
    allRows("History", (from, to) => svc.from("candidate_events").select("candidate_id, details, created_at")
      .in("candidate_id", candIds).eq("action", "stage_changed").gte("created_at", oldest).order("created_at").range(from, to)),
    svc.from("profiles").select("id, email, full_name, subscription_tier, subscription_status, trial_ends_at, is_admin").in("id", userIds),
  ])
  if (cErr) throw new Error(`Candidates: ${cErr.message}`)
  if (uErr) throw new Error(`Profiles: ${uErr.message}`)

  const live = new Map(((cands ?? []) as Row[])
    .filter((c) => c.listed_at && isPublicStage(c.founder_stage) && !["rejected", "merged"].includes(c.state as string))
    .map((c) => [c.id as string, c]))
  const projectIds = [...live.values()].map((c) => c.project_id).filter(Boolean) as string[]
  const { data: projects } = projectIds.length ? await svc.from("projects").select("id, name, brand_name").in("id", projectIds) : { data: [] }
  const projectOf = new Map(((projects ?? []) as Row[]).map((p) => [p.id as string, p]))
  const nameOf = (c: Row) => {
    const p = c.project_id ? projectOf.get(c.project_id as string) : undefined
    return ((p?.brand_name as string) || (p?.name as string) || (c.title as string))
  }
  const users = new Map(((profiles ?? []) as AlertUser[])
    .filter((u) => u.email && founderWatchAccess(u, true) === "full")
    .map((u) => [u.id, u]))

  const byUser = new Map<string, { follow: Row; moves: { name: string; stage: PublicStage; at: string }[] }[]>()
  for (const f of list) {
    const c = live.get(f.candidate_id as string)
    if (!c || !users.has(f.user_id as string)) continue
    const since = String(f.last_notified_at ?? f.created_at)
    const moves = events
      .filter((e) => e.candidate_id === c.id && String(e.created_at) > since && isPublicStage((e.details as Row | null)?.to_stage))
      .map((e) => ({ name: nameOf(c), stage: (e.details as Row).to_stage as PublicStage, at: String(e.created_at) }))
    if (moves.length === 0) continue
    // Only the latest move per card: a card that went Exploring then Building in a day is one line.
    const latest = moves.sort((a, b) => a.at.localeCompare(b.at)).at(-1)!
    byUser.set(f.user_id as string, [...(byUser.get(f.user_id as string) ?? []), { follow: f, moves: [latest] }])
  }

  for (const [userId, items] of byUser) {
    const user = users.get(userId)!
    const moves = items.flatMap((i) => i.moves)
    result.users++
    const ok = await sendEmail({ to: user.email!, ...buildFounderWatchEmail(user, moves) })
    if (!ok) { result.failed++; continue }
    result.emails++
    result.moves += moves.length
    // The cursor moves to the move just emailed (not the job's start time), so
    // a stage change saved while the job runs is neither lost nor sent twice.
    for (const i of items) {
      await svc.from("founder_watch_follows").update({ last_notified_at: i.moves.at(-1)!.at })
        .eq("user_id", userId).eq("candidate_id", i.follow.candidate_id as string)
    }
  }
  return result
}

