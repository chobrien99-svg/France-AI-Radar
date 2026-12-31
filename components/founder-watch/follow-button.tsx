"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"

export function FollowButton({ candidateId, following }: { candidateId: string; following: boolean }) {
  const router = useRouter()
  const [on, setOn] = useState(following)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    setBusy(true)
    setError(null)
    const res = await fetch("/api/founders-to-watch/follow", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ candidate_id: candidateId, follow: !on }),
    })
    setBusy(false)
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      return setError(data.error ?? "Something went wrong")
    }
    setOn(!on)
    router.refresh()
  }

  return (
    <div className="text-right">
      <Button size="sm" variant={on ? "default" : "outline"} disabled={busy} onClick={toggle}
        title={on ? "You'll get an email when this project moves stage. Click to stop." : "Get an email when this project moves stage"}>
        {busy ? "…" : on ? "Following" : "Follow"}
      </Button>
      {error && <p className="mt-1 text-[11px] text-destructive">{error}</p>}
    </div>
  )
}
