import { requireAdmin } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { StartupImport } from "@/components/admin/startup-import"
import type { DraftPrefill } from "@/components/admin/startup-drafter"
import { cleanSiren, cleanUrls } from "@/lib/drafting/prompt"

type Params = { siren?: string | string[]; name?: string | string[]; url?: string | string[]; candidate?: string | string[] }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

// Links from the signal desk and the To vet queue open this page pre-filled:
//   ?siren=123456789  &name=Acme  &url=https://… (repeatable)  &candidate=<detection_candidates.id>
// Nothing runs until the editor clicks "Write draft with Claude".
export default async function ImportStartupPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin()
  const p = await searchParams
  const prefill: DraftPrefill = {
    siren: cleanSiren(one(p.siren)) ?? undefined,
    name: one(p.name)?.slice(0, 200) || undefined,
    urls: cleanUrls(Array.isArray(p.url) ? p.url : p.url ? [p.url] : []),
  }
  const candidate = one(p.candidate)
  if (candidate && /^[0-9a-f-]{36}$/i.test(candidate)) {
    const svc = await createServiceClient()
    const { data } = await svc.from("detection_candidates").select("id, title").eq("id", candidate).maybeSingle()
    if (data) {
      prefill.candidateId = data.id
      prefill.context = `From the early-detection candidate "${data.title}". Its summary and sources are sent with the draft.`
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Admin › Startups</p>
        <h1 className="mt-0.5 text-[24px] font-bold text-foreground">Draft and import a startup</h1>
        <p className="mt-2 text-[13px] text-muted-foreground">
          Let Claude draft the profile here from a SIREN, links and documents, or paste a draft that the France AI Radar
          Claude Project produced. Check it, review the preview, then create it. The startup is saved as a Draft, never
          published directly.
        </p>
      </div>
      <StartupImport prefill={prefill} />
    </div>
  )
}
