import type { SupabaseClient } from "@supabase/supabase-js"
import type { FounderLocal, ProgramLink, Signal } from "@/components/radar/briefing"
import { loadRoundInvestors } from "@/lib/investors"
import { loadTechnicalProfile, type TechnicalProfile } from "@/lib/technical-profile"
import type { OrganizationProfile, Venture } from "@/lib/types"

export type BriefingData = {
  signals: Signal[]
  founders: FounderLocal[]
  programs: ProgramLink[]
  investors: { name: string; is_lead: boolean }[]
  profileData: OrganizationProfile | null
  tech: TechnicalProfile
  sectorNames: string[]
  place: string
}

/**
 * Everything a briefing shows about one company, read with the service
 * client (these tables aren't publicly readable). What a visitor actually
 * sees is gated by the page that renders it.
 */
export async function loadBriefingData(svc: SupabaseClient, venture: Venture): Promise<BriefingData> {
  const [{ data: signalsRaw }, { data: foundersRaw }, { data: programsRaw }, { data: profileDataRaw }, { data: sectorRows }, tech, { data: roundRows }] =
    await Promise.all([
      svc
        .from("signals")
        .select("id, organization_id, signal_date, signal_type, strength, title, description, source_name, source_url")
        .eq("organization_id", venture.id)
        .order("signal_date", { ascending: false }),
      svc.from("organization_people").select("role, people(*)").eq("organization_id", venture.id).eq("is_founder", true),
      svc
        .from("program_organizations")
        .select("id, membership_role, notes, program_editions(name, cohort_label, year, programs(name, program_type))")
        .eq("organization_id", venture.id),
      svc.from("organization_profiles").select("*").eq("organization_id", venture.id).maybeSingle(),
      svc.from("organization_sectors").select("is_primary, sectors(name)").eq("organization_id", venture.id),
      loadTechnicalProfile(svc, venture.id),
      svc.from("funding_rounds").select("id").eq("organization_id", venture.id).order("announced_date", { ascending: false, nullsFirst: false }),
    ])

  const programs = (programsRaw ?? []).map((row: Record<string, unknown>) => {
    const ed = Array.isArray(row.program_editions)
      ? (row.program_editions as Record<string, unknown>[])[0]
      : (row.program_editions as Record<string, unknown> | null)
    const prog = ed
      ? (Array.isArray(ed.programs) ? (ed.programs as Record<string, unknown>[])[0] : (ed.programs as Record<string, unknown> | null))
      : null
    return {
      id: row.id as string,
      program_name: (prog?.name as string) ?? "Unknown",
      program_type: (prog?.program_type as string) ?? "other",
      edition_label: (ed?.cohort_label as string) ?? (ed?.name as string) ?? null,
      year: (ed?.year as number) ?? null,
      membership_role: row.membership_role as string | null,
    }
  })

  const founders = (foundersRaw ?? [])
    .map((row: Record<string, unknown>) => {
      const p = (Array.isArray(row.people) ? row.people[0] : row.people) as Record<string, unknown> | null
      if (!p) return null
      return {
        id: p.id as string,
        full_name: p.full_name as string,
        slug: (p.slug as string | null) ?? null,
        role: (row.role as string | null) ?? null,
        short_bio: (p.short_bio as string | null) ?? null,
        bio: (p.bio as string | null) ?? null,
        linkedin_url: (p.linkedin_url as string | null) ?? null,
        previous_exits: (p.previous_exits as number) ?? 0,
        big_tech_employer: (p.big_tech_employer as string | null) ?? null,
        academic_lab: (p.academic_lab as string | null) ?? null,
        has_phd: !!p.has_phd,
        is_repeat_founder: !!p.is_repeat_founder,
        has_big_tech_background: !!p.has_big_tech_background,
      }
    })
    .filter(Boolean) as FounderLocal[]

  // Every investor across the rounds, latest round first, each listed once (lead if it led any round)
  const roundIds = ((roundRows ?? []) as { id: string }[]).map((r) => r.id)
  const byRound = await loadRoundInvestors(svc, roundIds)
  const investors: { name: string; is_lead: boolean }[] = []
  for (const id of roundIds) {
    for (const inv of byRound[id] ?? []) {
      const seen = investors.find((x) => x.name === inv.name)
      if (seen) seen.is_lead ||= inv.is_lead
      else investors.push({ name: inv.name, is_lead: inv.is_lead })
    }
  }

  const sectorNames = ((sectorRows ?? []) as Array<{ is_primary: boolean; sectors: { name: string } | { name: string }[] | null }>)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((r) => (Array.isArray(r.sectors) ? r.sectors[0] : r.sectors)?.name)
    .filter(Boolean) as string[]

  const secondaryCity = (venture as unknown as { secondary_city?: { name: string } | null }).secondary_city?.name
  const place = [venture.cities?.name, secondaryCity].filter(Boolean).join(" & ")

  return {
    signals: (signalsRaw ?? []) as Signal[],
    founders,
    programs,
    investors,
    profileData: profileDataRaw as OrganizationProfile | null,
    tech,
    sectorNames,
    place,
  }
}
