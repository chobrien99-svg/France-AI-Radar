import { redirect } from "next/navigation"
import { createServiceClient } from "@/lib/supabase/server"
import { loadShowcase } from "@/lib/showcase"

export const dynamic = "force-dynamic"

// Stable link to the showcase brief, the one real profile an editor has opened
// to every signed-in account. Until one is chosen, explain the product instead.
export default async function SampleBriefPage() {
  const showcase = await loadShowcase(await createServiceClient())
  redirect(showcase ? `/startup/${showcase.slug}` : "/how-it-works#example")
}
