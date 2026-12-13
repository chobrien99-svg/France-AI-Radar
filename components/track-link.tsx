"use client"

import Link from "next/link"
import { useEffect } from "react"
import { Events } from "@/lib/analytics"

type CtaEvent = Parameters<typeof Events.ctaClicked>[0]

/** A link that records which call to action was clicked, and where. */
export function TrackLink({ event, location, ...props }: React.ComponentProps<typeof Link> & { event: CtaEvent; location: string }) {
  return <Link {...props} onClick={() => Events.ctaClicked(event, location)} />
}

/** Records one sample-briefing view after hydration. */
export function TrackSampleView({ slug, signedIn }: { slug: string; signedIn: boolean }) {
  useEffect(() => {
    Events.sampleBriefingViewed(slug, signedIn)
  }, [slug, signedIn])
  return null
}
