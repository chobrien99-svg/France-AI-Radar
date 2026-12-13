import { notFound } from "next/navigation"
import Link from "next/link"
import { requireAdmin } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { StartupForm, type StartupFormValues, type TagRow } from "@/components/admin/startup-form"
import { Button } from "@/components/ui/button"
import { DeleteStartupButton } from "@/components/admin/delete-startup-button"
import { LinkedFounders } from "@/components/admin/linked-founders"
import { LinkedSignals } from "@/components/admin/linked-signals"
import { MonitoringSettings, type MonitoringState } from "@/components/admin/monitoring-settings"
import { LinkedGrants } from "@/components/admin/linked-grants"
import { LinkedFundingRounds } from "@/components/admin/linked-funding-rounds"
import { loadRoundInvestors } from "@/lib/investors"
import { LinkedPrograms } from "@/components/admin/linked-programs"
import { LinkedLegalEntities } from "@/components/admin/linked-legal-entities"
import { LinkedSectors } from "@/components/admin/linked-sectors"
import { TechnicalClassification } from "@/components/admin/technical-classification"
import { loadTechnicalProfile, loadVocabulary } from "@/lib/technical-profile"
import { pappersConfigured } from "@/lib/monitoring/pappers"

export default async function EditStartupPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  const supabase = await createServiceClient()

  const [
    { data: startup },
    { data: linkedRaw },
    { data: allFoundersRaw },
    { data: grantsRaw },
    { data: signalsRaw },
    { data: fundingRoundsRaw },
    { data: programLinksRaw },
    { data: legalEntitiesRaw },
    { data: sectorLinksRaw },
    { data: allSectorsRaw },
    { data: monitoringRaw },
    vocab,
  ] = await Promise.all([
    supabase.from("organizations").select("*, cities!organizations_city_id_fkey(name), secondary_city:cities!organizations_secondary_city_id_fkey(name), organization_tags(tag, strength), organization_profiles(*)").eq("id", id).single(),
    supabase.from("organization_people").select("role, people(id, full_name, slug)").eq("organization_id", id),
    supabase.from("people").select("id, full_name, slug, role").order("full_name"),
    supabase.from("grants").select("*").eq("organization_id", id).order("awarded_date", { ascending: false }),
    supabase.from("signals").select("*").eq("organization_id", id).order("signal_date", { ascending: false }),
    supabase.from("funding_rounds").select("*").eq("organization_id", id).order("announced_date", { ascending: false }),
    supabase.from("program_organizations").select("id, membership_role, program_editions(name, cohort_label, year, programs(name, program_type))").eq("organization_id", id),
    supabase.from("legal_entities").select("*").eq("organization_id", id),
    supabase.from("organization_sectors").select("id, is_primary, sectors(name)").eq("organization_id", id),
    supabase.from("sectors").select("id, name").order("name"),
    supabase.from("monitoring_state").select("enabled, search_aliases, exclude_terms, last_checked_at").eq("organization_id", id).maybeSingle(),
    loadVocabulary(supabase),
  ])

  if (!startup) notFound()

  const technicalProfile = await loadTechnicalProfile(supabase, id, vocab)

  const linkedFounders = (linkedRaw ?? []).map((row: { role: string | null; people: unknown }) => {
    const f = row.people as { id: string; full_name: string; slug: string | null }
    return { id: f.id, full_name: f.full_name, slug: f.slug, role: row.role }
  })

  // Founders with no other startup: offered for deletion alongside this one.
  const { data: otherLinks } = linkedFounders.length
    ? await supabase.from("organization_people").select("person_id")
        .in("person_id", linkedFounders.map((f) => f.id)).neq("organization_id", id)
    : { data: [] }
  const linkedElsewhere = new Set((otherLinks ?? []).map((l: { person_id: string }) => l.person_id))
  const soloFounders = [...new Map(linkedFounders.filter((f) => !linkedElsewhere.has(f.id)).map((f) => [f.id, { id: f.id, name: f.full_name }])).values()]

  const allFounders = (allFoundersRaw ?? []).map((f: { id: string; full_name: string; slug: string | null; role: string | null }) => ({
    id: f.id, full_name: f.full_name, slug: f.slug, role: f.role,
  }))

  const tags: TagRow[] = (startup.organization_tags ?? []).map(
    (t: { tag: string; strength: number }) => ({ tag: t.tag, strength: t.strength })
  )

  const grants = (grantsRaw ?? []) as Array<{
    id: string; grant_name: string; granting_body: string | null;
    amount_eur: number | null; awarded_date: string | null;
    program: string | null; description: string | null; source_url: string | null
  }>

  const signals = (signalsRaw ?? []) as Array<{
    id: string; signal_type: string; signal_date: string | null;
    strength: number | null; title: string; description: string | null;
    source_url: string | null; source_name: string | null
  }>

  const roundRows = (fundingRoundsRaw ?? []) as Array<{
    id: string; stage: string; amount_eur: number | null;
    announced_date: string | null; source_url: string | null;
    source_name: string | null; notes: string | null; is_estimated: boolean
  }>
  const roundInvestors = await loadRoundInvestors(supabase, roundRows.map((r) => r.id))
  const fundingRounds = roundRows.map((r) => ({ ...r, investors: roundInvestors[r.id] ?? [] }))

  const programLinks = (programLinksRaw ?? []).map((row: Record<string, unknown>) => {
    // program_editions may come as object or array depending on Supabase inference
    const ed = Array.isArray(row.program_editions)
      ? (row.program_editions as Record<string, unknown>[])[0]
      : (row.program_editions as Record<string, unknown> | null)
    const prog = ed
      ? (Array.isArray(ed.programs) ? (ed.programs as Record<string, unknown>[])[0] : ed.programs as Record<string, unknown> | null)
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

  const legalEntities = (legalEntitiesRaw ?? []) as Array<{
    id: string; legal_name: string; legal_form: string | null;
    siren: string | null; siret: string | null; capital_eur: number | null;
    incorporation_date: string | null; registered_city: string | null;
    naf_code: string | null; naf_label: string | null
  }>

  const sectorLinks = (sectorLinksRaw ?? []).map((row: Record<string, unknown>) => {
    const sec = Array.isArray(row.sectors)
      ? (row.sectors as Record<string, unknown>[])[0]
      : (row.sectors as Record<string, unknown> | null)
    return {
      id: row.id as string,
      sector_name: (sec?.name as string) ?? "Unknown",
      is_primary: row.is_primary as boolean,
    }
  })

  const allSectors = (allSectorsRaw ?? []) as Array<{ id: string; name: string }>

  const profile = Array.isArray(startup.organization_profiles)
    ? startup.organization_profiles[0]
    : startup.organization_profiles

  const initialValues: Partial<StartupFormValues> = {
    name: startup.name ?? "",
    slug: startup.slug ?? "",
    city: (startup.cities as { name: string } | null)?.name ?? "",
    secondary_city: (startup.secondary_city as { name: string } | null)?.name ?? "",
    country: startup.country ?? "France",
    founded_date: startup.founded_date ?? "",
    first_seen_at: startup.first_seen_at ? startup.first_seen_at.slice(0, 10) : "",
    status: startup.status ?? "active",
    website: startup.website ?? "",
    linkedin_url: startup.linkedin_url ?? "",
    email: startup.email ?? "",
    phone: startup.phone ?? "",
    description: startup.description ?? "",
    investor_brief: profile?.investor_brief ?? "",
    analyst_note: profile?.analyst_note ?? "",
    known_facts: profile?.known_facts ?? "",
    open_questions: profile?.open_questions ?? "",
    first_call_questions: profile?.first_call_questions ?? "",
    is_public_sample: profile?.is_public_sample ? "true" : "",
    product_description: profile?.product_description ?? "",
    target_market: profile?.target_market ?? "",
    competitive_landscape: profile?.competitive_landscape ?? "",
    technical_thesis: profile?.technical_thesis ?? "",
    ai_product_role: profile?.ai_product_role ?? "",
    technology_positioning: profile?.technology_positioning ?? "",
    technology_maturity: profile?.technology_maturity ?? "",
    technology_differentiation: profile?.technology_differentiation ?? "",
    current_strategy: profile?.current_strategy ?? "",
    business_model_hypothesis: profile?.business_model_hypothesis ?? "",
    total_raised_eur: startup.total_raised_eur != null ? String(startup.total_raised_eur) : "",
    last_round: startup.last_round ?? "",
    est_next_raise: profile?.est_next_raise ?? "",
    fundraising_status: startup.fundraising_status ?? "unknown",
    fundraising_signal_summary: profile?.fundraising_signal_summary ?? "",
    entity_complexity: profile?.entity_complexity ?? "",
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Admin › Startups
          </p>
          <h1 className="mt-0.5 font-serif text-[24px] font-bold text-foreground">{startup.name}</h1>
          <div className="mt-2 flex items-center gap-3">
            <span className={`badge-signal ${
              startup.status === "active" ? "badge-signal-positive"
              : startup.status === "draft" ? "badge-signal-warning"
              : startup.status === "archived" ? "badge-signal-risk"
              : "badge-signal-neutral"
            }`}>
              {startup.status === "active" ? "Published" : startup.status === "draft" ? "Draft" : startup.status === "archived" ? "Archived" : "Inactive"}
            </span>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/startup/${startup.slug}`} target="_blank">
                View live →
              </Link>
            </Button>
          </div>
        </div>
        <DeleteStartupButton startupId={id} startupName={startup.name} soloFounders={soloFounders} />
      </div>

      <StartupForm
        initialValues={initialValues}
        initialTags={tags}
        startupId={id}
        initialLogoUrl={(startup.logo_url as string | null) ?? null}
        technicalClassification={
          <TechnicalClassification organizationId={id} profile={technicalProfile} vocab={vocab} />
        }
      />

      <LinkedFounders
        organizationId={id}
        linkedPeople={linkedFounders}
        allPeople={allFounders}
      />

      <LinkedSignals
        organizationId={id}
        signals={signals}
      />

      <MonitoringSettings
        organizationId={id}
        state={(monitoringRaw as MonitoringState) ?? null}
        hasSiren={legalEntities.some((e) => Boolean(e.siren))}
        startupName={startup.name ?? ""}
        pappersEnabled={pappersConfigured()}
      />

      <LinkedGrants
        organizationId={id}
        grants={grants}
      />

      <LinkedFundingRounds
        organizationId={id}
        rounds={fundingRounds}
      />

      <LinkedPrograms
        organizationId={id}
        programs={programLinks}
      />

      <LinkedLegalEntities
        organizationId={id}
        entities={legalEntities}
      />

      <LinkedSectors
        organizationId={id}
        sectors={sectorLinks}
        allSectors={allSectors}
      />
    </div>
  )
}
