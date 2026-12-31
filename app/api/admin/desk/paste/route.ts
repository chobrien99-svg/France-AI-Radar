import { NextRequest, NextResponse } from "next/server"
import { getAdminUser } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { analysisConfigured } from "@/lib/monitoring/analyze"
import { MAX_PASTE_CHARS } from "@/lib/desk/paste"
import { triagePaste } from "@/lib/desk/triage"

export const runtime = "nodejs"
export const maxDuration = 300

// Signal desk, "Paste anything":
//   POST { text: "…email, scan report or chatbot answer…", label?: "Pappers alert" }
//   → { finds: [{ kind, name, siren, url, headline, summary, date, outcome }] }
export async function POST(request: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  if (!analysisConfigured()) return NextResponse.json({ error: "ANTHROPIC_API_KEY is not set in Vercel" }, { status: 503 })
  const body = (await request.json().catch(() => ({}))) as { text?: unknown; label?: unknown }
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (text.length < 20) return NextResponse.json({ error: "Paste some text first" }, { status: 400 })
  if (text.length > MAX_PASTE_CHARS) return NextResponse.json({ error: `That's too long; paste at most ${MAX_PASTE_CHARS.toLocaleString("en-GB")} characters at a time` }, { status: 400 })
  const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 60) : "by hand"
  const svc = await createServiceClient()
  const result = await triagePaste(svc, text, label, Date.now() + 240_000)
  return NextResponse.json(result, { status: result.error ? 502 : 200 })
}
