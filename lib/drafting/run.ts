// Server side of profile drafting: gathers the register record, filed
// documents, To vet research and uploaded PDFs, then asks Claude for a draft
// in the startup template's format. See lib/drafting/prompt.ts.
import { readFile } from "node:fs/promises"
import path from "node:path"
import Anthropic from "@anthropic-ai/sdk"
import type { createServiceClient } from "@/lib/supabase/server"
import { downloadInpiActe, getInpiAttachments, getInpiCompany } from "@/lib/monitoring/inpi"
import {
  addUsage, buildRequestText, costUsd, isPdfUrl, pickActes, summarizeInpiRecord, summarizeLead,
  type DraftRequest, type GatheredContext, type Usage,
} from "@/lib/drafting/prompt"

type Svc = Awaited<ReturnType<typeof createServiceClient>>

/** Private bucket for PDFs uploaded for a draft; each file is deleted after drafting. */
export const DRAFT_BUCKET = "draft-documents"
/** Per file; also the most the documents together can weigh (see MAX_PDF_TOTAL). */
export const DRAFT_MAX_BYTES = 20 * 1024 * 1024

// Drafting is the Radar's highest-stakes writing step, so the most capable
// Opus is the default. DRAFT_MODEL switches it without a deploy.
const MODEL = process.env.DRAFT_MODEL?.trim() || "claude-opus-5-6"
/** Claude's request limit is 32 MB; base64 adds a third, so PDFs are capped below that. */
const MAX_PDF_TOTAL = 22 * 1024 * 1024

export function draftingConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY)
}

export async function ensureDraftBucket(svc: Svc): Promise<string | null> {
  const { data } = await svc.storage.getBucket(DRAFT_BUCKET)
  if (data) return null
  const { error } = await svc.storage.createBucket(DRAFT_BUCKET, {
    public: false,
    fileSizeLimit: DRAFT_MAX_BYTES,
    allowedMimeTypes: ["application/pdf"],
  })
  return error && !/already exists/i.test(error.message) ? error.message : null
}

/**
 * Removes uploads left behind by drafts that never ran (a later upload failed,
 * the tab was closed). Best effort; files older than a day are removed.
 */
export async function sweepOldUploads(svc: Svc): Promise<void> {
  const cutoff = Date.now() - 24 * 3600_000
  const { data: folders } = await svc.storage.from(DRAFT_BUCKET).list("drafts", { limit: 100 })
  const stale: string[] = []
  for (const f of folders ?? []) {
    const { data: files } = await svc.storage.from(DRAFT_BUCKET).list(`drafts/${f.name}`, { limit: 20 })
    for (const file of files ?? []) {
      if (file.created_at && Date.parse(file.created_at) < cutoff) stale.push(`drafts/${f.name}/${file.name}`)
    }
  }
  if (stale.length) await svc.storage.from(DRAFT_BUCKET).remove(stale)
}

let template: string | null = null
async function loadTemplate(): Promise<string> {
  template ??= await readFile(path.join(process.cwd(), "docs/claude-project/France_AI_Radar_Startup_Template.md"), "utf8")
  return template
}

type Pdf = { name: string; bytes: Buffer }

export type DraftResult =
  | { ok: true; text: string; model: string; costUsd: number; usage: Usage; notes: string[]; documents: string[] }
  | { ok: false; error: string; notes: string[] }

/** Gathers everything, asks Claude, and removes the uploaded files afterwards. */
export async function draftProfile(svc: Svc, req: DraftRequest): Promise<DraftResult> {
  const notes: string[] = []
  const pdfs: Pdf[] = []
  const ctx: GatheredContext = { registry: null, lead: null, candidate: null, documents: [] }
  try {
    // 1. The INPI register: record and the most useful filed documents (statutes first)
    if (req.siren) await gatherInpi(req.siren, ctx, pdfs, notes)

    // 2. Earlier work in the Radar: To vet research and the early-detection candidate
    if (req.siren) {
      const { data } = await svc.from("company_leads").select("name, research").eq("siren", req.siren).maybeSingle()
      ctx.lead = summarizeLead(data)
    }
    if (req.candidateId) ctx.candidate = await candidateSummary(svc, req.candidateId)

    // 3. The editor's uploads
    for (const p of req.uploads) {
      const { data, error } = await svc.storage.from(DRAFT_BUCKET).download(p)
      if (error || !data) {
        notes.push(`Could not read the upload ${path.basename(p)}.`)
        continue
      }
      pdfs.push({ name: path.basename(p).replace(/^\d+-/, ""), bytes: Buffer.from(await data.arrayBuffer()) })
    }
  } finally {
    if (req.uploads.length) await svc.storage.from(DRAFT_BUCKET).remove(req.uploads).catch(() => undefined)
  }

  // Keep the request under Claude's size limit: drop the last documents if needed
  let total = 0
  const kept = pdfs.filter((p) => {
    if (total + p.bytes.length > MAX_PDF_TOTAL) {
      notes.push(`Left out ${p.name}: the documents together are too large for one request.`)
      return false
    }
    total += p.bytes.length
    return true
  })
  ctx.documents = kept.map((p) => p.name)

  const pdfLinks = req.urls.filter(isPdfUrl)
  const webLinks = req.urls.filter((u) => !isPdfUrl(u))
  if (!kept.length && !pdfLinks.length && !webLinks.length && !ctx.registry && !ctx.lead && !ctx.candidate && !req.notes) {
    return { ok: false, error: "Nothing to draft from: no document, link, notes or register record could be read.", notes }
  }

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...kept.map((p): Anthropic.Beta.BetaContentBlockParam => ({
      type: "document",
      title: p.name,
      source: { type: "base64", media_type: "application/pdf", data: p.bytes.toString("base64") },
    })),
    ...pdfLinks.map((url): Anthropic.Beta.BetaContentBlockParam => ({ type: "document", title: url, source: { type: "url", url } })),
    { type: "text", text: buildRequestText(req, { ...ctx, documents: [...ctx.documents, ...pdfLinks] }, webLinks) },
  ]

  const result = await askClaude(await loadTemplate(), content, webLinks)
  if ("error" in result) return { ok: false, error: result.error, notes }
  return { ok: true, ...result, notes, documents: [...ctx.documents, ...pdfLinks] }
}

async function gatherInpi(siren: string, ctx: GatheredContext, pdfs: Pdf[], notes: string[]) {
  if (!process.env.INPI_USERNAME || !process.env.INPI_PASSWORD) {
    notes.push("The INPI login is not set, so the register record and filed documents were not read.")
    return
  }
  try {
    ctx.registry = summarizeInpiRecord(await getInpiCompany(siren))
  } catch (err) {
    notes.push(`INPI register record not read: ${err instanceof Error ? err.message : "error"}.`)
    return
  }
  try {
    const actes = pickActes(await getInpiAttachments(siren))
    for (const a of actes) {
      try {
        pdfs.push({ name: `INPI ${a.label} (filed ${a.filed}).pdf`, bytes: await downloadInpiActe(siren, a.id) })
      } catch (err) {
        notes.push(`INPI document "${a.label}" (${a.filed}) not read: ${err instanceof Error ? err.message : "error"}.`)
      }
    }
    if (!actes.length) notes.push("INPI lists no public filed documents (other than accounts) for this company.")
  } catch (err) {
    notes.push(`INPI filed documents not listed: ${err instanceof Error ? err.message : "error"}.`)
  }
}

async function candidateSummary(svc: Svc, id: string): Promise<string | null> {
  const { data: c } = await svc
    .from("detection_candidates")
    .select("kind, title, summary, why_surfaced, ai_terms")
    .eq("id", id)
    .maybeSingle()
  if (!c) return null
  const { data: ev } = await svc
    .from("candidate_evidence")
    .select("source_records(url, title, event_date)")
    .eq("candidate_id", id)
    .limit(10)
  const { data: subjects } = await svc
    .from("candidate_subjects")
    .select("role, proposed_name, proposed_affiliation")
    .eq("candidate_id", id)
    .neq("status", "rejected")
    .limit(20)
  const records = (ev ?? []).flatMap((e) => {
    const r = (e as { source_records?: unknown }).source_records
    return (Array.isArray(r) ? r : r ? [r] : []) as { url: string | null; title: string | null; event_date: string | null }[]
  })
  return [
    `Kind: ${c.kind}`,
    `Title: ${c.title}`,
    c.summary && `Summary: ${c.summary}`,
    c.why_surfaced && `Why it surfaced: ${c.why_surfaced}`,
    c.ai_terms?.length ? `AI terms: ${c.ai_terms.join(", ")}` : null,
    ...(subjects ?? []).map((sj) => `Named ${sj.role}: ${sj.proposed_name}${sj.proposed_affiliation ? ` (${sj.proposed_affiliation})` : ""}`),
    ...records.map((r) => `Source: ${r.title ?? ""}${r.event_date ? ` (${r.event_date})` : ""} ${r.url ?? ""}`.trim()),
  ].filter(Boolean).join("\n")
}

let client: Anthropic | null = null

async function askClaude(
  system: string,
  content: Anthropic.Beta.BetaContentBlockParam[],
  webLinks: string[],
): Promise<{ text: string; model: string; costUsd: number; usage: Usage } | { error: string }> {
  client ??= new Anthropic({ timeout: 280_000, maxRetries: 1 })
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }]
  const tools: Anthropic.Beta.BetaToolUnion[] = webLinks.length
    ? [{ type: "web_fetch_20260318", name: "web_fetch", max_uses: Math.min(webLinks.length + 2, 10), blocked_domains: ["linkedin.com"], max_content_tokens: 30_000 }]
    : []
  let usage: Usage = { input_tokens: 0, output_tokens: 0 }
  let cost = 0
  let text = ""
  let model = MODEL
  try {
    // A web fetch loop can pause; resume it a couple of times at most.
    for (let turn = 0; turn < 3; turn++) {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 32_000,
        betas: ["server-side-fallback-2026-07-01"],
        // If the model declines (a false positive on a safety check), the API
        // retries the same request on a suitable fallback model.
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        // The template is the same for every draft: cache it for an hour, so
        // drafting several startups in a row costs much less.
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }],
        messages,
        ...(tools.length ? { tools } : {}),
      })
      const response = await stream.finalMessage()
      model = response.model || MODEL
      usage = addUsage(usage, response.usage as Usage)
      cost += costUsd(model, response.usage as Usage)
      text += response.content.filter((b) => b.type === "text").map((b) => (b.type === "text" ? b.text : "")).join("")
      if (response.stop_reason === "refusal") return { error: "Claude declined to draft this profile." }
      if (response.stop_reason === "max_tokens") return { error: "The draft was cut off (too long). Try with fewer documents." }
      if (response.stop_reason !== "pause_turn") break
      messages.push({ role: "assistant", content: response.content })
    }
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return { error: "ANTHROPIC_API_KEY is invalid." }
    if (err instanceof Anthropic.RateLimitError) return { error: "The Claude API is rate limiting requests. Wait a minute and try again." }
    if (err instanceof Anthropic.APIError) return { error: `Claude API error ${err.status ?? ""}: ${err.message.replace(/\s+/g, " ").slice(0, 300)}` }
    return { error: err instanceof Error ? err.message : "Drafting failed." }
  }
  if (!text.trim()) return { error: "Claude returned no draft." }
  return { text, model, costUsd: Math.round(cost * 1000) / 1000, usage }
}
