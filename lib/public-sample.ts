import type { SupabaseClient } from "@supabase/supabase-js"
import { radarOrgIds } from "@/lib/radar-data"

// ------------------------------------------------------------------
// Public sample briefings.
//
// Editors approve a small pool of real, published profiles ("Approved as a
// public sample" on the startup's edit page). The pool:
//  - is readable in full by every signed-in account, free Reader included
//    ("Start here" and the profile pages);
//  - supplies the one briefing anyone can read without an account at
//    /sample-brief: the pool member with the most recent strong signal, so the
//    public sample refreshes itself as new evidence comes in.
// Nothing outside the pool is ever shown in full without a plan.
// ------------------------------------------------------------------

export type SampleCandidate = {
  id: string
  slug: string
  name: string
  description: string | null
  /** Most recent signal of strength 4 or 5, if any */
  latestStrong: { date: string; title: string; type: string; strength: number } | null
  latestSignalDate: string | null
}

/** A signal counts as strong from this strength (Strong, Major). */
export const STRONG = 4

/**
 * Orders the pool: most recent strong signal first; members without one
 * follow, by their latest signal; then by name so the order is stable.
 */
export function rankSamples(pool: SampleCandidate[]): SampleCandidate[] {
  return [...pool].sort(
    (a, b) =>
      (b.latestStrong?.date ?? "").localeCompare(a.latestStrong?.date ?? "") ||
      (b.latestSignalDate ?? "").localeCompare(a.latestSignalDate ?? "") ||
      a.name.localeCompare(b.name),
  )
}

/** The approved pool, ranked. Only active companies that are on the Radar. */
export async function loadSamplePool(svc: SupabaseClient): Promise<SampleCandidate[]> {
  const { data: rows } = await svc
    .from("organization_profiles")
    .select("organization_id, organizations!inner(id, slug, name, description, status, organization_type)")
    .eq("is_public_sample", true)
  const orgs = ((rows ?? []) as { organizations: unknown }[])
    .map((r) => (Array.isArray(r.organizations) ? r.organizations[0] : r.organizations) as
      | { id: string; slug: string; name: string; description: string | null; status: string; organization_type: string }
      | null)
    .filter((o): o is NonNullable<typeof o> => !!o && o.status === "active" && o.organization_type === "startup")
  if (orgs.length === 0) return []

  const onRadar = await radarOrgIds(svc)
  const live = orgs.filter((o) => onRadar.has(o.id))
  if (live.length === 0) return []

  const { data: sigs } = await svc
    .from("signals")
    .select("organization_id, signal_date, signal_type, strength, title")
    .in("organization_id", live.map((o) => o.id))
    .order("signal_date", { ascending: false })

  const pool = live.map((o): SampleCandidate => {
    const own = ((sigs ?? []) as { organization_id: string; signal_date: string | null; signal_type: string; strength: number | null; title: string }[])
      .filter((s) => s.organization_id === o.id && s.signal_date)
    const strong = own.find((s) => (s.strength ?? 0) >= STRONG)
    return {
      id: o.id,
      slug: o.slug,
      name: o.name,
      description: o.description,
      latestStrong: strong ? { date: strong.signal_date!, title: strong.title, type: strong.signal_type, strength: strong.strength! } : null,
      latestSignalDate: own[0]?.signal_date ?? null,
    }
  })
  return rankSamples(pool)
}

/** The briefing shown publicly at /sample-brief, or null if none is approved. */
export async function loadPublicSample(svc: SupabaseClient): Promise<SampleCandidate | null> {
  return (await loadSamplePool(svc))[0] ?? null
}
