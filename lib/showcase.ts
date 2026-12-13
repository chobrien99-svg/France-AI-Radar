import type { SupabaseClient } from "@supabase/supabase-js"
import { isRadarOrg } from "@/lib/radar-data"

/**
 * The showcase brief: one real, published Radar profile that an editor has
 * chosen (Admin › Startups › edit › "Showcase"). Every signed-in account can
 * read it in full, so visitors see the real depth of a brief before paying.
 * Returns null when none is set or the company isn't live on the Radar.
 */
export async function loadShowcase(svc: SupabaseClient): Promise<{ id: string; slug: string; name: string } | null> {
  const { data } = await svc
    .from("organization_profiles")
    .select("organization_id, organizations!inner(id, slug, name, status, organization_type)")
    .eq("is_showcase", true)
    .limit(1)
    .maybeSingle()
  if (!data) return null
  const raw = (data as { organizations: unknown }).organizations
  const org = (Array.isArray(raw) ? raw[0] : raw) as { id: string; slug: string; name: string; status: string; organization_type: string } | null
  if (!org || org.status !== "active" || org.organization_type !== "startup") return null
  if (!(await isRadarOrg(svc, org.id))) return null
  return { id: org.id, slug: org.slug, name: org.name }
}
