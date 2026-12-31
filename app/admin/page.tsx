import Link from "next/link"
import { requireAdmin } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { Button } from "@/components/ui/button"

export default async function AdminDashboard() {
  await requireAdmin()
  const supabase = await createServiceClient()

  const [
    { count: totalStartups },
    { count: activeStartups },
    { count: draftStartups },
    { count: signalsToReview },
    { count: leadsToVet },
    { count: foundersToWatch },
  ] = await Promise.all([
    supabase.from("product_organizations").select("*", { count: "exact", head: true })
      .eq("product_id", (await supabase.from("product_catalog").select("id").eq("slug", "ai-radar").single()).data?.id ?? ""),
    supabase.from("organizations").select("*, product_organizations!inner(product_catalog!inner(slug))", { count: "exact", head: true })
      .eq("product_organizations.product_catalog.slug", "ai-radar").eq("status", "active"),
    supabase.from("organizations").select("*, product_organizations!inner(product_catalog!inner(slug))", { count: "exact", head: true })
      .eq("product_organizations.product_catalog.slug", "ai-radar").eq("status", "draft"),
    supabase.from("signal_candidates").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("company_leads").select("siren", { count: "exact", head: true }).eq("status", "new"),
    supabase.from("detection_candidates").select("id", { count: "exact", head: true }).not("founder_stage", "is", null),
  ])

  return (
    <div>
      <div className="mb-8 flex items-center justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Admin</p>
          <h1 className="mt-0.5 font-serif text-[24px] font-bold text-foreground">Dashboard</h1>
        </div>
        <Button asChild>
          <Link href="/admin/startups/new">+ Add Startup</Link>
        </Button>
      </div>

      <div className="grid grid-cols-6 gap-4">
        <StatCard label="AI Radar startups" value={totalStartups ?? 0} />
        <StatCard label="Published" value={activeStartups ?? 0} />
        <StatCard label="Drafts" value={draftStartups ?? 0} />
        <Link href="/admin/signals" className="block transition-opacity hover:opacity-80">
          <StatCard label="Signals to review" value={signalsToReview ?? 0} />
        </Link>
        <Link href="/admin/leads" className="block transition-opacity hover:opacity-80">
          <StatCard label="Companies to vet" value={leadsToVet ?? 0} />
        </Link>
        <Link href="/admin/candidates?watch=all" className="block transition-opacity hover:opacity-80">
          <StatCard label="Founders to watch" value={foundersToWatch ?? 0} />
        </Link>
      </div>

      <div className="mt-10">
        <h2 className="mb-3 text-[15px] font-semibold text-foreground">Quick links</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" asChild>
            <Link href="/admin/startups">Manage Startups →</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/admin/startups/new">Add New Startup →</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/database" target="_blank">View Live Database →</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/database/founders-to-watch" target="_blank">Founders to watch: subscriber view →</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="border-l-2 border-l-primary bg-card p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-[28px] font-bold text-foreground">{value}</p>
    </div>
  )
}
