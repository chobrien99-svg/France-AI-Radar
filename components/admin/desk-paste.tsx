"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { DirectoryMatch, Outcome, TriagedFind } from "@/lib/desk/paste"
import { draftHref } from "@/lib/desk/items"

const ORIGINS = ["Pappers alert", "Claude daily scan", "ChatGPT", "Newsletter", "Email", "Other"]

const KIND_LABEL = { news: "News", company: "Company", person: "Person" } as const

function OutcomeLine({ f, onAdd, adding, added }: { f: TriagedFind; onAdd: (m: DirectoryMatch) => void; adding: string | null; added: Set<string> }) {
  const o: Outcome = f.outcome
  switch (o.status) {
    case "queued_signal":
      return <p className="text-emerald-700">Drafted for {o.organization}. Waiting in <Link href="/admin/signals" className="underline">Signals</Link>.</p>
    case "dismissed_signal":
      return <p className="text-muted-foreground">Claude thinks this isn&rsquo;t about {o.organization}: {o.reason} (kept under Signals › Dismissed by Claude)</p>
    case "already_queued":
      return <p className="text-muted-foreground">Already in the queue or on {o.organization}&rsquo;s page.</p>
    case "on_radar":
      return <p className="text-muted-foreground">{o.organization} is already on the Radar.{o.slug && <> <Link href={`/startup/${o.slug}`} className="underline">View</Link></>}</p>
    case "added_to_vet":
      return (
        <p className="text-emerald-700">
          Added to <Link href="/admin/leads" className="underline">To vet</Link> (SIREN {o.siren}).{" "}
          <Link href={draftHref({ siren: o.siren, name: f.name !== o.siren ? f.name : null, urls: [f.url] })} className="underline">Draft profile</Link>
        </p>
      )
    case "already_on_vet":
      return <p className="text-muted-foreground">Already on <Link href="/admin/leads" className="underline">To vet</Link> (SIREN {o.siren}).</p>
    case "matches":
      if (!o.matches.length) return <p className="text-muted-foreground">Only companies already in the database match this name.</p>
      return (
        <div>
          <p className="text-muted-foreground">No SIREN in the text. Companies of that name in the government directory; pick the right one:</p>
          <ul className="mt-1 space-y-1">
            {o.matches.map((m) => (
              <li key={m.siren} className="flex flex-wrap items-center gap-2">
                <span>{m.name} · {[`SIREN ${m.siren}`, m.city, m.created_on && `registered ${m.created_on}`, m.activity].filter(Boolean).join(" · ")}</span>
                {added.has(m.siren)
                  ? <span className="text-emerald-700">Added to To vet</span>
                  : <Button size="sm" variant="outline" disabled={adding !== null} onClick={() => onAdd(m)}>{adding === m.siren ? "Adding…" : "Add to To vet"}</Button>}
              </li>
            ))}
          </ul>
        </div>
      )
    case "noted":
      return <p className="text-muted-foreground">{o.reason}</p>
    case "error":
      return <p className="text-destructive">Problem: {o.reason}</p>
  }
}

/** Paste an alert email, scan report or chatbot answer; Claude sorts each find into the right queue. */
export function DeskPaste() {
  const router = useRouter()
  const [text, setText] = useState("")
  const [origin, setOrigin] = useState(ORIGINS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [finds, setFinds] = useState<TriagedFind[] | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())

  async function sort() {
    setBusy(true)
    setError(null)
    setFinds(null)
    const res = await fetch("/api/admin/desk/paste", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, label: origin }),
    }).catch(() => null)
    const data = (await res?.json().catch(() => ({}))) as { finds?: TriagedFind[]; error?: string } | undefined
    setBusy(false)
    if (!res || !res.ok) return setError(data?.error ?? "Could not reach the server")
    setFinds(data?.finds ?? [])
    router.refresh()
  }

  async function addMatch(m: DirectoryMatch) {
    setAdding(m.siren)
    const res = await fetch("/api/admin/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", sirens: m.siren }),
    }).catch(() => null)
    setAdding(null)
    if (res?.ok) {
      setAdded((s) => new Set(s).add(m.siren))
      router.refresh()
    } else setError(`Could not add ${m.name}`)
  }

  return (
    <div className="bg-card p-4">
      <p className="text-[14px] font-semibold text-foreground">Paste anything</p>
      <p className="mt-0.5 text-[12px] text-muted-foreground">
        A Pappers or BODACC alert email, the Claude daily scan report, a ChatGPT answer, a newsletter. Claude lists each startup,
        company or event in it and files it: news about a Radar startup becomes a draft in Signals, a new company goes to To vet.
        Nothing is published.
      </p>
      <Textarea
        className="mt-3 min-h-[140px] font-mono text-[12px]"
        placeholder="Paste here…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={busy}
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
          From
          <Select className="w-44 text-[13px]" value={origin} onChange={(e) => setOrigin(e.target.value)} disabled={busy}>
            {ORIGINS.map((o) => <option key={o} value={o}>{o}</option>)}
          </Select>
        </label>
        <Button onClick={sort} disabled={busy || text.trim().length < 20}>{busy ? "Claude is reading… (up to a minute)" : "Sort it"}</Button>
        {finds && !busy && <Button variant="outline" onClick={() => { setText(""); setFinds(null) }}>Clear</Button>}
      </div>
      {error && <p className="mt-3 text-[12px] text-destructive">{error}</p>}
      {finds && (
        <div className="mt-4">
          <p className="text-[12px] font-medium text-foreground">{finds.length ? `${finds.length} find${finds.length === 1 ? "" : "s"}` : "Claude found no startup, company or event in this text."}</p>
          <ul className="mt-2 space-y-2">
            {finds.map((f, i) => (
              <li key={i} className="border-l-2 border-l-border pl-3 text-[12px]">
                <p className="text-foreground">
                  <span className="mr-2 bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{KIND_LABEL[f.kind]}</span>
                  <span className="font-medium">{f.name}</span>
                  {f.headline && f.headline !== f.name && <span className="text-muted-foreground"> · {f.headline}</span>}
                  {f.url && <> · <a href={f.url} target="_blank" rel="noreferrer" className="underline">source</a></>}
                </p>
                <div className="mt-0.5"><OutcomeLine f={f} onAdd={addMatch} adding={adding} added={added} /></div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
