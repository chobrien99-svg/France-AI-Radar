import { NextRequest, NextResponse } from "next/server"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { ReviewError } from "@/lib/detection/review"
import { founderWatchAccess, setFollow } from "@/lib/detection/founder-watch"

export const runtime = "nodejs"

// Follow or unfollow a Founders to watch card: { candidate_id, follow: boolean }.
// Only for users who can see the full list (Professional, Enterprise, admins)
// and only once the list is switched on (admins can test it before).
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 })
  const { data: profile } = await supabase.from("profiles")
    .select("subscription_tier, subscription_status, trial_ends_at, is_admin").eq("id", user.id).single()
  const access = founderWatchAccess(profile)
  if (access !== "full" && access !== "preview") return NextResponse.json({ error: "Following is part of the Professional plan" }, { status: 403 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const candidateId = typeof body?.candidate_id === "string" ? body.candidate_id : ""
  if (!candidateId) return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  try {
    return NextResponse.json({ ok: true, ...(await setFollow(await createServiceClient(), user.id, candidateId, body?.follow === true)) })
  } catch (err) {
    if (err instanceof ReviewError) return NextResponse.json({ error: err.message }, { status: 400 })
    console.error("[founders-to-watch/follow] failed:", err)
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 })
  }
}
