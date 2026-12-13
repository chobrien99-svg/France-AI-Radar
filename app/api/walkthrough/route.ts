import { NextResponse, type NextRequest } from "next/server"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { escapeHtml, isEmailConfigured, sendEmail, SITE_URL } from "@/lib/email"
import { parseWalkthroughRequest } from "@/lib/walkthrough-request"

export const runtime = "nodejs"

// Public: no account or plan is needed to ask for a walkthrough.
export async function POST(request: NextRequest) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }
  // Honeypot: real visitors never see or fill this field.
  if (body && typeof body === "object" && (body as Record<string, unknown>).website) {
    return NextResponse.json({ ok: true })
  }

  const parsed = parseWalkthroughRequest(body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const req = parsed.value

  const { data: { user } } = await (await createClient()).auth.getUser()
  const svc = await createServiceClient()
  const { error } = await svc.from("onboarding_requests").insert({ ...req, user_id: user?.id ?? null })
  if (error) {
    console.error("[walkthrough] insert failed:", error.message)
    return NextResponse.json({ error: "Sorry, that didn't go through. Please try again, or email us from the Contact page." }, { status: 500 })
  }

  // Tell the team. A failed email never blocks the visitor's confirmation.
  const to = process.env.WALKTHROUGH_NOTIFY_EMAIL
  if (to && isEmailConfigured()) {
    const rows: [string, string | null][] = [
      ["Name", req.full_name],
      ["Email", req.email],
      ["Host", req.host],
      ["From", req.source],
      ["Firm", [req.firm, req.role, req.firm_type].filter(Boolean).join(" · ") || null],
      ["Stages", req.stages.join(", ") || null],
      ["Sectors", req.sectors],
      ["Finds companies today", req.current_sourcing],
      ["Worth a first call when", req.first_call_trigger],
      ["Founder qualification", req.founder_qualification_interest],
      ["Workflow", req.workflow_interest],
      ["Availability", req.availability],
      ["Notes", req.notes],
    ]
    const filled = rows.filter(([, v]) => v)
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">
<p>New walkthrough request.</p>
<table>${filled.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#666;vertical-align:top">${escapeHtml(k)}</td><td>${escapeHtml(v!)}</td></tr>`).join("")}</table>
<p><a href="${SITE_URL}/admin/walkthroughs">Open in Admin</a></p></div>`
    const text = ["New walkthrough request.", ...filled.map(([k, v]) => `${k}: ${v}`), `${SITE_URL}/admin/walkthroughs`].join("\n")
    await sendEmail({ to, subject: `Walkthrough request: ${req.full_name}${req.firm ? ` (${req.firm})` : ""}`, html, text })
  }

  return NextResponse.json({ ok: true })
}
