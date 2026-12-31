"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { createClient } from "@/lib/supabase/client"

/** Values a link from the signal desk (or the To vet queue) can pre-fill. */
export type DraftPrefill = {
  siren?: string
  name?: string
  urls?: string[]
  candidateId?: string
  /** Shown above the form, e.g. the candidate's title. */
  context?: string
}

type DraftResponse =
  | { ok: true; text: string; model: string; costUsd: number; notes: string[]; documents: string[] }
  | { ok: false; error: string; notes: string[] }

const BUCKET = "draft-documents"
// Claude reads at most about 22 MB of PDFs per draft (its request limit,
// once encoded), so files and their total are capped before uploading.
const MAX_MB = 20
const MAX_TOTAL_MB = 22

/**
 * "Draft from documents": the site reads the INPI register record and filed
 * documents, the editor's PDFs and links, and asks Claude for a draft in the
 * template's format. The reply lands in the import box below and is checked
 * automatically; the editor still reviews and clicks Create.
 */
export function StartupDrafter({ prefill, onDrafted }: { prefill?: DraftPrefill; onDrafted: (text: string) => void }) {
  const [siren, setSiren] = useState(prefill?.siren ?? "")
  const [name, setName] = useState(prefill?.name ?? "")
  const [links, setLinks] = useState((prefill?.urls ?? []).join("\n"))
  const [notes, setNotes] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [result, setResult] = useState<DraftResponse | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!busy) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [busy])

  const hasMaterial = Boolean(siren.trim() || links.trim() || notes.trim() || files.length || prefill?.candidateId)

  function addFiles(list: FileList | null) {
    if (!list) return
    const picked = [...list].filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name))
    const tooBig = picked.filter((f) => f.size > MAX_MB * 1024 * 1024)
    if (tooBig.length) setStatus(`Skipped (over ${MAX_MB} MB): ${tooBig.map((f) => f.name).join(", ")}`)
    setFiles((prev) => {
      const next = [...prev]
      const over: string[] = []
      for (const f of picked.filter((f) => f.size <= MAX_MB * 1024 * 1024)) {
        const total = next.reduce((n, x) => n + x.size, 0) + f.size
        if (total > MAX_TOTAL_MB * 1024 * 1024 || next.length >= 8) over.push(f.name)
        else next.push(f)
      }
      if (over.length) setStatus(`Not added (PDFs together can be at most ${MAX_TOTAL_MB} MB, 8 files): ${over.join(", ")}. Compress them or give a link instead.`)
      return next
    })
  }

  async function upload(file: File): Promise<string> {
    const res = await fetch("/api/admin/startups/draft/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: file.name, size: file.size }),
    })
    const data = (await res.json().catch(() => null)) as { path?: string; token?: string; error?: string } | null
    if (!data?.path || !data.token) throw new Error(data?.error ?? `upload link refused (${res.status})`)
    const { error } = await createClient().storage.from(BUCKET).uploadToSignedUrl(data.path, data.token, file, { contentType: "application/pdf" })
    if (error) throw new Error(error.message)
    return data.path
  }

  async function run() {
    setBusy(true)
    setResult(null)
    setStartedAt(Date.now())
    setNow(Date.now())
    const uploads: string[] = []
    try {
      for (const [i, f] of files.entries()) {
        setStatus(`Uploading ${i + 1} of ${files.length}: ${f.name}`)
        uploads.push(await upload(f))
      }
      setStatus("Reading the register and documents, then writing the draft. This usually takes one to three minutes.")
      const res = await fetch("/api/admin/startups/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siren, name, urls: links, notes, uploads, candidateId: prefill?.candidateId }),
      })
      const data = (await res.json().catch(() => null)) as DraftResponse | null
      if (!data) {
        setResult({ ok: false, error: res.status === 504 ? "The draft took too long (over 5 minutes). Try with fewer or shorter documents." : `The server answered ${res.status} without details.`, notes: [] })
      } else {
        setResult(data)
        if (data.ok) {
          setFiles([])
          onDrafted(data.text)
        }
      }
    } catch (err) {
      // Don't leave uploaded decks behind when the draft never ran
      if (uploads.length) {
        await fetch("/api/admin/startups/draft/upload", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: uploads }),
        }).catch(() => undefined)
      }
      setResult({ ok: false, error: `Upload failed: ${err instanceof Error ? err.message : "unknown error"}`, notes: [] })
    }
    setStatus(null)
    setBusy(false)
  }

  const elapsed = startedAt && busy ? Math.max(0, Math.round((now - startedAt) / 1000)) : null
  const review = result?.ok ? result.text.split("```json")[0].trim() : ""

  return (
    <div className="border border-border p-5">
      <p className="text-[14px] font-semibold text-foreground">Draft from documents</p>
      <p className="mt-1 text-[12px] text-muted-foreground">
        Give a SIREN and the site reads the INPI register record and filed documents (statutes first) itself. Add links,
        PDFs (deck, press, papers) or pasted text if you have them. Claude writes the draft with the startup template; it
        lands in the box below and is checked automatically. Nothing is saved until you click Create.
      </p>
      {prefill?.context && <p className="mt-3 border-l-2 border-l-primary bg-accent px-3 py-2 text-[12px] text-foreground">{prefill.context}</p>}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">SIREN</label>
          <Input value={siren} onChange={(e) => setSiren(e.target.value)} placeholder="9 digits" inputMode="numeric" />
        </div>
        <div>
          <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">Company name (optional)</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Helps when there is no SIREN" />
        </div>
      </div>
      <div className="mt-3">
        <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">Links (one per line: website, press, PDF links)</label>
        <Textarea className="min-h-[70px] text-[12px]" value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://…" />
      </div>
      <div className="mt-3">
        <label className="mb-1 block text-[12px] font-semibold text-muted-foreground">Notes or pasted text (optional)</label>
        <Textarea className="min-h-[70px] text-[12px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="An email alert, interview notes, what you already know…" />
      </div>
      <div className="mt-3">
        <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = "" }} />
        <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={busy}>Add PDFs</Button>
        {files.length > 0 && (
          <ul className="mt-2 space-y-1">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-[12px] text-foreground">
                {f.name} <span className="text-muted-foreground">({(f.size / 1024 / 1024).toFixed(1)} MB)</span>
                {!busy && <button type="button" className="text-muted-foreground underline" onClick={() => setFiles((prev) => prev.filter((_, n) => n !== i))}>remove</button>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={run} disabled={!hasMaterial || busy}>{busy ? "Drafting…" : "Write draft with Claude"}</Button>
        {busy && elapsed !== null && <span className="text-[12px] text-muted-foreground">{elapsed}s</span>}
        {!busy && <span className="text-[12px] text-muted-foreground">Takes 1–3 minutes; usually well under $1 per profile.</span>}
      </div>
      {status && <p className="mt-2 text-[12px] text-muted-foreground">{status}</p>}

      {result && !result.ok && <p className="mt-3 text-[12px] text-destructive">{result.error}</p>}
      {result?.ok && (
        <p className="mt-3 text-[12px] text-foreground">
          Draft written from {result.documents.length ? result.documents.join(", ") : "the register record, links and notes"}. Cost about ${result.costUsd.toFixed(2)} ({result.model}).
        </p>
      )}
      {result && result.notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5">
          {result.notes.map((n) => <li key={n} className="text-[12px] text-muted-foreground">{n}</li>)}
        </ul>
      )}
      {review && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[12px] font-semibold text-foreground">Claude&apos;s review notes: conflicts, gaps, sources by field</summary>
          <pre className="mt-2 max-h-[420px] overflow-auto whitespace-pre-wrap bg-muted p-3 text-[12px] text-foreground">{review}</pre>
        </details>
      )}
    </div>
  )
}
