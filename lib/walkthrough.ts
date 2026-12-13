// "Book a 10-minute Radar walkthrough": hosts and their scheduling pages.
// Booking itself happens on an existing scheduling service (Calendly,
// Cal.com, Google Calendar appointment pages…). Set one public booking URL
// per host in Vercel; a host without one isn't offered. With neither set,
// /walkthrough falls back to a request form and the team replies with times.

export type WalkthroughHost = { key: "chris" | "helen"; name: string; role: string; url: string | null }

/** Only real web pages are used as booking links. */
function bookingUrl(value: string | undefined): string | null {
  const v = (value ?? "").trim()
  return /^https:\/\//i.test(v) ? v : null
}

export function walkthroughHosts(): WalkthroughHost[] {
  return [
    { key: "chris", name: "Chris O’Brien", role: "Founder and Editor, The French Tech Journal", url: bookingUrl(process.env.WALKTHROUGH_URL_CHRIS) },
    { key: "helen", name: "Helen O’Reilly-Durand", role: "Co-Founder and Deputy Editor", url: bookingUrl(process.env.WALKTHROUGH_URL_HELEN) },
  ]
}

/** Link to the walkthrough page, tagged with where the click came from. */
export function bookingHref(from: string): string {
  return `/walkthrough?from=${encodeURIComponent(from)}`
}

export const WALKTHROUGH_LABEL = "Book a 10-minute Radar walkthrough"
