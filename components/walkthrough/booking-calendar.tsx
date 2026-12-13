"use client"

import { useState } from "react"
import { Events } from "@/lib/analytics"

type Host = { key: string; name: string; role: string; url: string; embed: string }

/** The hosts' scheduling pages, shown inside the page, one at a time. */
export function BookingCalendar({ hosts, location }: { hosts: Host[]; location: string }) {
  const [active, setActive] = useState(hosts[0]?.key)
  const host = hosts.find((h) => h.key === active) ?? hosts[0]
  if (!host) return null

  return (
    <div>
      {hosts.length > 1 && (
        <div className="r2-hosts" role="tablist" aria-label="Choose who you'd like to meet" style={{ marginBottom: 14 }}>
          {hosts.map((h) => (
            <button
              key={h.key}
              type="button"
              role="tab"
              aria-selected={h.key === host.key}
              className={h.key === host.key ? "on" : undefined}
              onClick={() => {
                setActive(h.key)
                Events.ctaClicked("walkthrough_clicked", `${location}:${h.key}`)
              }}
            >
              {h.name}
            </button>
          ))}
        </div>
      )}
      <p className="r2-mono-sm" style={{ marginBottom: 10 }}>{host.name} · {host.role}</p>
      <iframe key={host.key} src={host.embed} title={`Book a walkthrough with ${host.name}`} className="r2-cal" loading="lazy" />
      <p className="r2-note" style={{ marginTop: 8 }}>
        Calendar not loading?{" "}
        <a href={host.url} target="_blank" rel="noopener noreferrer" className="r2-inline" onClick={() => Events.ctaClicked("walkthrough_clicked", `${location}:${host.key}:new_tab`)}>
          Open {host.name.split(" ")[0]}&apos;s booking page in a new tab
        </a>
        .
      </p>
    </div>
  )
}
