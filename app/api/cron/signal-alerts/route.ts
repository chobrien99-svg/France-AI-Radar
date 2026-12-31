import { NextResponse, type NextRequest } from "next/server"
import { createServiceClient } from "@/lib/supabase/server"
import { sendSignalAlerts } from "@/lib/signal-alerts"
import { sendFounderWatchAlerts } from "@/lib/detection/founder-watch"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Run daily by Vercel Cron (see vercel.json): emails subscribers the new
// signals on startups they set alerts on, then (once Founders to watch is
// switched on) followers the stage moves on cards they follow. Vercel sends
// "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const svc = await createServiceClient()
    const result = await sendSignalAlerts(svc)
    let foundersToWatch: unknown = null
    try {
      foundersToWatch = await sendFounderWatchAlerts(svc)
    } catch (err) {
      // Never let the newer job stop the signal alerts from reporting success.
      console.error("[cron/signal-alerts] founders to watch failed:", err)
      foundersToWatch = { error: "failed" }
    }
    return NextResponse.json({ ...result, foundersToWatch })
  } catch (err) {
    console.error("[cron/signal-alerts] failed:", err)
    return NextResponse.json({ error: "Failed" }, { status: 500 })
  }
}
