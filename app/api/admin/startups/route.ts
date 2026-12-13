import { NextRequest, NextResponse } from "next/server"
import { getAdminUser } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const body = await request.json()
  const { tags = [], ...fields } = body

  const supabase = await createServiceClient()

  // Resolve city name → city_id
  let cityId: string | null = null
  if (fields.city) {
    const { data: cityRow } = await supabase
      .from("cities")
      .select("id")
      .eq("name", fields.city)
      .maybeSingle()
    if (cityRow) {
      cityId = cityRow.id
    } else {
      // Create the city if it doesn't exist
      const citySlug = fields.city.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      const { data: newCity } = await supabase
        .from("cities")
        .insert({ name: fields.city, slug: citySlug, country: fields.country || "France" })
        .select("id")
        .single()
      cityId = newCity?.id ?? null
    }
  }

  // Resolve secondary city
  let secondaryCityId: string | null = null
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
      secondaryCityId = newCity?.id ?? null
    }
  }

  // Create organization
  const { data: startup, error } = await supabase
    .from("organizations")
    .insert({
      organization_type: "startup",
      name: fields.name,
      slug: fields.slug,
      country: fields.country || "France",
      city_id: cityId,
      secondary_city_id: secondaryCityId,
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
    })
    .select("id, slug")
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Only one showcase brief: clear the flag elsewhere before setting it here.
  if (fields.is_showcase === "true") {
    await supabase.from("organization_profiles").update({ is_showcase: false }).eq("is_showcase", true).neq("organization_id", startup.id)
  }

  // Upsert profile fields to organization_profiles
  const profileFields = {
    organization_id: startup.id,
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

  await supabase
    .from("organization_profiles")
    .upsert(profileFields, { onConflict: "organization_id" })

  // Insert tags
  if (tags.length > 0) {
    await supabase.from("organization_tags").insert(
      tags.map((t: { tag?: string; label?: string; strength: number | string }) => ({
        organization_id: startup.id,
        tag: t.tag || t.label || "",
        strength: typeof t.strength === "number" ? t.strength : t.strength === "strong" ? 5 : t.strength === "moderate" ? 3 : t.strength === "weak" ? 1 : 2,
      }))
    )
  }

  // Assign to AI Radar product
  const { data: product } = await supabase
    .from("product_catalog")
    .select("id")
    .eq("slug", "ai-radar")
    .single()

  if (product) {
    await supabase
      .from("product_organizations")
      .insert({ product_id: product.id, organization_id: startup.id })
  }

  return NextResponse.json(startup, { status: 201 })
}
