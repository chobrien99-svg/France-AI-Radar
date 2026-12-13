import { NextRequest, NextResponse } from "next/server"
import { getAdminUser } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"

export const runtime = "nodejs"

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  const body = await request.json()
  const { tags = [], ...fields } = body

  const supabase = await createServiceClient()

  // Resolve city name → city_id
  let cityId: string | undefined = undefined
  if (fields.city) {
    const { data: cityRow } = await supabase
      .from("cities")
      .select("id")
      .eq("name", fields.city)
      .limit(1)
      .maybeSingle()
    if (cityRow) {
      cityId = cityRow.id
    } else {
      const citySlug = fields.city.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      const { data: newCity } = await supabase
        .from("cities")
        .insert({ name: fields.city, slug: citySlug, country: fields.country || "France" })
        .select("id")
        .single()
      cityId = newCity?.id ?? undefined
    }
  }

  // Resolve secondary city name → secondary_city_id
  let secondaryCityId: string | undefined = undefined
  if (fields.secondary_city) {
    const { data: cityRow } = await supabase
      .from("cities")
      .select("id")
      .eq("name", fields.secondary_city)
      .limit(1)
      .maybeSingle()
    if (cityRow) {
      secondaryCityId = cityRow.id
    } else {
      const citySlug = fields.secondary_city.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      const { data: newCity } = await supabase
        .from("cities")
        .insert({ name: fields.secondary_city, slug: citySlug, country: "United States" })
        .select("id")
        .single()
      secondaryCityId = newCity?.id ?? undefined
    }
  }

  // Build update object — only include city_id if we resolved one
  const updateFields: Record<string, unknown> = {
    name: fields.name,
    slug: fields.slug,
    country: fields.country || "France",
    status: fields.status || "draft",
    website: fields.website || fields.website_url || null,
    linkedin_url: fields.linkedin_url || null,
    email: fields.email || fields.contact_email || null,
    phone: fields.phone || fields.contact_phone || null,
    description: fields.description || null,
    ...(fields.technology_layer ? { technology_layer: fields.technology_layer } : {}),
    total_raised_eur: fields.total_raised_eur ?? null,
    last_round: fields.last_round || null,
    fundraising_status: fields.fundraising_status || "unknown",
    founded_date: fields.founded_date || null,
    first_seen_at: fields.first_seen_at ? new Date(fields.first_seen_at).toISOString() : null,
    updated_at: new Date().toISOString(),
  }
  if (cityId !== undefined) updateFields.city_id = cityId
  if (secondaryCityId !== undefined) updateFields.secondary_city_id = secondaryCityId
  if (fields.secondary_city === "") updateFields.secondary_city_id = null

  const { data: startup, error } = await supabase
    .from("organizations")
    .update(updateFields)
    .eq("id", id)
    .select("id, slug")
    .maybeSingle()

  if (error) {
    console.error("Org update error:", error.message)
  }

  // Upsert profile fields to organization_profiles (independent of org update).
  // Only fields present in the request are written, so a field the form does
  // not send is left as it is instead of being cleared.
  const allProfileFields: Record<string, string | boolean | null> = {
    investor_brief: fields.investor_brief || null,
    analyst_note: fields.analyst_note || null,
    known_facts: fields.known_facts || null,
    open_questions: fields.open_questions || null,
    first_call_questions: fields.first_call_questions || null,
    is_showcase: fields.is_showcase === "true",
    product_description: fields.product_description || null,
    target_market: fields.target_market || null,
    competitive_landscape: fields.competitive_landscape || null,
    current_strategy: fields.current_strategy || null,
    business_model_hypothesis: fields.business_model_hypothesis || null,
    technical_thesis: fields.technical_thesis || null,
    ai_product_role: fields.ai_product_role || null,
    technology_positioning: fields.technology_positioning || null,
    technology_maturity: fields.technology_maturity || null,
    technology_differentiation: fields.technology_differentiation || null,
    fundraising_signal_summary: fields.fundraising_signal_summary || null,
    est_next_raise: fields.est_next_raise || null,
    entity_complexity: fields.entity_complexity || null,
  }
  // Only one showcase brief: clear the flag elsewhere before setting it here.
  if (fields.is_showcase === "true") {
    await supabase.from("organization_profiles").update({ is_showcase: false }).eq("is_showcase", true).neq("organization_id", id)
  }

  const profileFields = {
    organization_id: id,
    ...Object.fromEntries(Object.entries(allProfileFields).filter(([key]) => key in fields)),
  }

  await supabase
    .from("organization_profiles")
    .upsert(profileFields, { onConflict: "organization_id" })

  // Re-sync tags: delete all, re-insert
  await supabase.from("organization_tags").delete().eq("organization_id", id)
  if (tags.length > 0) {
    await supabase.from("organization_tags").insert(
      tags.map((t: { tag?: string; label?: string; strength: number | string }) => ({
        organization_id: id,
        tag: t.tag || t.label || "",
        strength: typeof t.strength === "number" ? t.strength : t.strength === "strong" ? 5 : t.strength === "moderate" ? 3 : t.strength === "weak" ? 1 : 2,
      }))
    )
  }

  return NextResponse.json(
    {
      ...(startup ?? { id, slug: fields.slug }),
      ...(error ? { _warning: `Org update failed: ${error.message}` } : {}),
    },
    error ? { status: 207 } : undefined
  )
}

// DELETE hides the startup (status → inactive) unless ?mode=permanent, which
// removes the organization row; the database cascades its profile, links,
// signals, rounds and so on. &founders=<id,id> names the people the admin
// confirmed; of those, only ones linked to this startup and left with no
// other startup afterwards are deleted.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { id } = await params
  const supabase = await createServiceClient()
  const { searchParams } = new URL(request.url)

  if (searchParams.get("mode") === "permanent") {
    const { data: links, error: linksError } = await supabase
      .from("organization_people").select("person_id").eq("organization_id", id)
    if (linksError) return NextResponse.json({ error: linksError.message }, { status: 500 })
    const linked = new Set((links ?? []).map((l: { person_id: string }) => l.person_id))
    const confirmed = (searchParams.get("founders") ?? "").split(",").filter(Boolean)
    const personIds = [...new Set(confirmed)].filter((p) => linked.has(p))

    const { data: deleted, error } = await supabase.from("organizations").delete().eq("id", id).select("id")
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!deleted?.length) return NextResponse.json({ error: "Startup not found" }, { status: 404 })

    let foundersDeleted = 0
    if (personIds.length) {
      const { data: stillLinked, error: checkError } = await supabase
        .from("organization_people").select("person_id").in("person_id", personIds)
      if (checkError) {
        return NextResponse.json({ deleted: true, foundersDeleted, _warning: `Startup deleted, founders kept: ${checkError.message}` })
      }
      const keep = new Set((stillLinked ?? []).map((l: { person_id: string }) => l.person_id))
      const orphans = personIds.filter((p) => !keep.has(p))
      if (orphans.length) {
        const { error: peopleError } = await supabase.from("people").delete().in("id", orphans)
        if (peopleError) {
          return NextResponse.json({ deleted: true, foundersDeleted, _warning: `Startup deleted, founders kept: ${peopleError.message}` })
        }
        foundersDeleted = orphans.length
      }
    }
    return NextResponse.json({ deleted: true, foundersDeleted })
  }

  const { error } = await supabase
    .from("organizations")
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .eq("id", id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ hidden: true })
}
