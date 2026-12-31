import { NextRequest, NextResponse } from "next/server"
import { getAdminUser } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { hasMaterial, parseDraftRequest } from "@/lib/drafting/prompt"
import { draftProfile, draftingConfigured } from "@/lib/drafting/run"

export const runtime = "nodejs"
// Reading the documents and writing the draft takes one to three minutes.
export const maxDuration = 300

// Drafts a startup profile with Claude from a SIREN, links, notes and
// uploaded PDFs. Returns the reply text for the import box; writes nothing
// to the database (the editor checks and creates the Draft afterwards).
//   POST { siren?, name?, urls?, notes?, uploads?, candidateId? }
export async function POST(request: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  if (!draftingConfigured()) {
    return NextResponse.json({ ok: false, error: "ANTHROPIC_API_KEY is not set in Vercel, so drafting is switched off.", notes: [] }, { status: 400 })
  }
  const req = parseDraftRequest(await request.json().catch(() => ({})))
  if (!hasMaterial(req)) {
    return NextResponse.json({ ok: false, error: "Give a SIREN, a link, notes or a PDF to draft from.", notes: [] }, { status: 400 })
  }
  const svc = await createServiceClient()
  const result = await draftProfile(svc, req)
  return NextResponse.json(result, { status: result.ok ? 200 : 502 })
}
