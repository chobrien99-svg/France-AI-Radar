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

/**
 * The address to show inside the page. Scheduling services allow their public
 * booking pages to be framed; Calendly also takes parameters for an inline view.
 */
export function embedUrl(url: string, siteHost: string): string {
  try {
    const u = new URL(url)
    if (/(^|\.)calendly\.com$/i.test(u.hostname)) {
      u.searchParams.set("embed_type", "Inline")
      u.searchParams.set("embed_domain", siteHost)
      u.searchParams.set("hide_gdpr_banner", "1")
    }
    return u.toString()
  } catch {
    return url
  }
}

/** Hosts with a booking page, ready for <BookingCalendar>. */
export function bookableHosts(siteUrl: string) {
  const host = (() => {
    try {
      return new URL(siteUrl).host
    } catch {
      return "www.franceairadar.com"
    }
  })()
  return walkthroughHosts()
    .filter((h): h is WalkthroughHost & { url: string } => !!h.url)
    .map((h) => ({ key: h.key, name: h.name, role: h.role, url: h.url, embed: embedUrl(h.url, host) }))
}
