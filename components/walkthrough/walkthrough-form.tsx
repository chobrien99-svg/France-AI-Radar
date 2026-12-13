"use client"

import { useState } from "react"
import { FIRM_TYPES, FOUNDER_QUALIFICATION, STAGES, WORKFLOW } from "@/lib/walkthrough-request"

type Props = {
  /** No host has a booking link: this form is the request, so availability is asked for. */
  requestMode: boolean
  /** Enterprise enquiry: no host or slot questions */
  enterprise?: boolean
  source: string | null
  defaultName?: string
  defaultEmail?: string
}

export function WalkthroughForm({ requestMode, enterprise = false, source, defaultName = "", defaultEmail = "" }: Props) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle")
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setState("sending")
    const fd = new FormData(e.currentTarget)
    const body: Record<string, unknown> = Object.fromEntries(fd.entries())
    body.stages = fd.getAll("stages")
    body.source = source
    try {
      const res = await fetch("/api/walkthrough", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.")
      setState("sent")
    } catch (err) {
      setError((err as Error).message)
      setState("idle")
    }
  }

  if (state === "sent") {
    return (
      <div className="r2-upsell" style={{ marginTop: 0, textAlign: "left" }}>
        <h5>Thank you</h5>
        <p style={{ margin: 0 }}>
          {enterprise
            ? "We've got your enquiry and will reply by email."
            : requestMode
            ? "We've got your request and will email you a few times for a 10-minute walkthrough."
            : "Your answers will be with us before the call. If you haven't picked a slot yet, use the calendar above."}
        </p>
      </div>
    )
  }

  return (
    <form className="r2-form" onSubmit={onSubmit}>
      {/* Honeypot for bots: hidden from people and screen readers. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden style={{ position: "absolute", left: -9999, width: 1, height: 1 }} />

      <div className="row2">
        <div>
          <label className="f" htmlFor="wt-name">Name</label>
          <input id="wt-name" name="full_name" type="text" required defaultValue={defaultName} autoComplete="name" />
        </div>
        <div>
          <label className="f" htmlFor="wt-email">Email</label>
          <input id="wt-email" name="email" type="email" required defaultValue={defaultEmail} autoComplete="email" />
        </div>
      </div>
      <div className="row2">
        <div>
          <label className="f" htmlFor="wt-firm">Firm <span className="hint">(optional)</span></label>
          <input id="wt-firm" name="firm" type="text" autoComplete="organization" />
        </div>
        <div>
          <label className="f" htmlFor="wt-role">Your role <span className="hint">(optional)</span></label>
          <input id="wt-role" name="role" type="text" autoComplete="organization-title" />
        </div>
      </div>

      {requestMode && !enterprise && (
        <>
          <div>
            <label className="f" htmlFor="wt-host">Who would you like to talk to?</label>
            <select id="wt-host" name="host" defaultValue="either">
              <option value="either">Either</option>
              <option value="chris">Chris O’Brien</option>
              <option value="helen">Helen O’Reilly-Durand</option>
            </select>
          </div>
          <div>
            <label className="f" htmlFor="wt-avail">When suits you? <span className="hint">(days, times, time zone)</span></label>
            <input id="wt-avail" name="availability" type="text" required placeholder="e.g. Tue or Thu mornings, Paris time" />
          </div>
        </>
      )}

      <div>
        <label className="f" htmlFor="wt-type">What kind of investor are you?</label>
        <select id="wt-type" name="firm_type" defaultValue="">
          <option value="">Choose…</option>
          {FIRM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <span className="f" style={{ display: "block", fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>Stages you invest at</span>
        <div className="opts">
          {STAGES.map((s) => (
            <label key={s}><input type="checkbox" name="stages" value={s} />{s}</label>
          ))}
        </div>
      </div>
      <div>
        <label className="f" htmlFor="wt-sectors">Sectors or themes you follow <span className="hint">(optional)</span></label>
        <input id="wt-sectors" name="sectors" type="text" placeholder="e.g. robotics, AI for health, developer tools" />
      </div>
      <div>
        <label className="f" htmlFor="wt-sourcing">How do you find early French AI companies today?</label>
        <textarea id="wt-sourcing" name="current_sourcing" placeholder="Tools, networks, events, inbound…" />
      </div>
      <div>
        <label className="f" htmlFor="wt-trigger">What makes a company worth a first call for you?</label>
        <textarea id="wt-trigger" name="first_call_trigger" />
      </div>
      <div>
        <label className="f" htmlFor="wt-fq">
          We&apos;re considering speaking to founders on an investor&apos;s behalf and adding what we learn to the brief. Would
          that be useful?
        </label>
        <select id="wt-fq" name="founder_qualification_interest" defaultValue="">
          <option value="">Choose…</option>
          {FOUNDER_QUALIFICATION.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="f" htmlFor="wt-wf">Where should Radar briefs end up in your workflow?</label>
        <select id="wt-wf" name="workflow_interest" defaultValue="">
          <option value="">Choose…</option>
          {WORKFLOW.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="f" htmlFor="wt-notes">Anything you&apos;d like us to cover? <span className="hint">(optional)</span></label>
        <textarea id="wt-notes" name="notes" />
      </div>

      {error && <p style={{ color: "var(--destructive)", fontSize: 13.5, margin: 0 }}>{error}</p>}
      <div>
        <button type="submit" className="r2-btn p" disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : enterprise ? "Send enquiry" : requestMode ? "Request a walkthrough" : "Send my answers"}
        </button>
      </div>
    </form>
  )
}
