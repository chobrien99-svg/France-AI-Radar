// Profile drafting: cleaning the editor's input, the request text sent to
// Claude, the INPI summaries, picking filed documents, and the cost estimate.
// Run with `npm test`.
import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import {
  AUTOMATED_RUN_INSTRUCTIONS, buildRequestText, cleanSiren, cleanUploads, cleanUrls, costUsd, hasMaterial,
  isPdfUrl, parseDraftRequest, pickActes, summarizeInpiRecord, summarizeLead,
} from "@/lib/drafting/prompt"
import { pdfBytes } from "@/lib/monitoring/inpi"

test("SIREN accepts spaces and dots, rejects anything else", () => {
  assert.equal(cleanSiren("952 418 325"), "952418325")
  assert.equal(cleanSiren("952.418.325"), "952418325")
  assert.equal(cleanSiren("95241832"), null)
  assert.equal(cleanSiren(952418325), null)
})

test("links: http(s) only, no duplicates, one per line or a list", () => {
  assert.deepEqual(cleanUrls("https://a.fr/x\n javascript:alert(1)\nhttps://a.fr/x\nftp://b.fr"), ["https://a.fr/x"])
  assert.deepEqual(cleanUrls(["http://b.fr/", 3]), ["http://b.fr/"])
  assert.equal(isPdfUrl("https://a.fr/deck.PDF?x=1"), true)
  assert.equal(isPdfUrl("https://a.fr/about"), false)
})

test("uploads must be paths the site handed out", () => {
  const ok = "drafts/123e4567-e89b-12d3-a456-426614174000/Deck_v3.pdf"
  assert.deepEqual(cleanUploads([ok, "drafts/../secret.pdf", "other/123e4567-e89b-12d3-a456-426614174000/x.pdf"]), [ok])
})

test("a request with nothing in it has no material", () => {
  assert.equal(hasMaterial(parseDraftRequest({ name: "Acme" })), false)
  assert.equal(hasMaterial(parseDraftRequest({ siren: "952418325" })), true)
  assert.equal(hasMaterial(parseDraftRequest({ candidateId: "123e4567-e89b-12d3-a456-426614174000" })), true)
})

test("request text: instructions first, then what was gathered, links and notes", () => {
  const req = parseDraftRequest({ siren: "952418325", name: "Mistral AI", notes: "Met at VivaTech" })
  const text = buildRequestText(req, { registry: "SIREN: 952418325", lead: null, candidate: null, documents: ["INPI Statuts.pdf"] }, ["https://mistral.ai"])
  assert.ok(text.startsWith(AUTOMATED_RUN_INSTRUCTIONS))
  assert.match(text, /1\. INPI Statuts\.pdf/)
  assert.match(text, /### INPI register record[\s\S]*SIREN: 952418325/)
  assert.match(text, /### Links to open\n- https:\/\/mistral\.ai/)
  assert.match(text, /Met at VivaTech/)
  assert.doesNotMatch(text, /To vet queue/)
})

test("INPI record summary keeps identity, capital, address and officers", () => {
  const record = {
    siren: "952418325",
    formality: { content: { personneMorale: {
      identite: { entreprise: { denomination: "MISTRAL AI", dateImmat: "2023-05-03", codeApe: "58.29C" }, description: { montantCapital: 1000, objet: "Logiciels d'IA" } },
      adresseEntreprise: { adresse: { numVoie: "15", typeVoie: "RUE", voie: "DES HALLES", codePostal: "75001", commune: "PARIS" } },
      composition: { pouvoirs: [{ roleEntreprise: "73", individu: { descriptionPersonne: { prenoms: ["Arthur"], nom: "MENSCH" } } }] },
    } } },
  }
  const s = summarizeInpiRecord(record)
  assert.match(s, /Legal name \(dénomination\): MISTRAL AI/)
  assert.match(s, /Share capital \(montantCapital, EUR\): 1000/)
  assert.match(s, /15 RUE DES HALLES, 75001, PARIS/)
  assert.match(s, /Arthur MENSCH \(role code 73\)/)
  assert.equal(summarizeInpiRecord(null), null)
})

test("filed documents: statutes first, accounts, deleted and confidential ones skipped", () => {
  const actes = pickActes({ actes: [
    { id: "a1", dateDepot: "2024-06-01", typeRdd: [{ typeActe: "Procès-verbal" }] },
    { id: "a2", dateDepot: "2023-05-03", typeRdd: [{ typeActe: "Statuts constitutifs" }] },
    { id: "a3", dateDepot: "2025-01-01", typeRdd: [{ typeActe: "Comptes annuels" }] },
    { id: "a4", dateDepot: "2025-02-01", deleted: true },
    { id: "a5", dateDepot: "2025-03-01", confidentiality: "Confidential" },
    { id: "a6", dateDepot: "2025-04-01", typeRdd: [{ typeActe: "Statuts mis à jour" }] },
  ] }, 3)
  assert.deepEqual(actes.map((a) => a.id), ["a6", "a2", "a1"])
})

test("To vet research summary", () => {
  const s = summarizeLead({ name: "OBSIDIA", research: { verdict: "startup", confidence: 0.8, summary: "Builds X.", website: "https://obsidia.ai", founders: ["Jane Doe, CEO"], links: [{ title: "Press", url: "https://p.fr" }] } })
  assert.match(s, /Verdict: startup \(confidence 0.8\)/)
  assert.match(s, /Founders: Jane Doe, CEO/)
  assert.match(s, /Link: Press https:\/\/p\.fr/)
  assert.equal(summarizeLead({ name: "X", research: null }), null)
})

test("cost: Opus 5.6 prices, cache writes 2x and reads 0.1x", () => {
  // (10k × $4 + 15k × $8 + 8k × $20) / 1M = $0.32
  assert.equal(costUsd("claude-opus-5-6", { input_tokens: 10_000, cache_creation_input_tokens: 15_000, output_tokens: 8_000 }), 0.32)
  assert.equal(costUsd("claude-opus-5-6", { input_tokens: 10_000, cache_read_input_tokens: 15_000, output_tokens: 8_000 }), 0.206)
})

test("INPI download: raw PDF, or a data URL inside JSON", () => {
  const pdf = Buffer.from("%PDF-1.7 hello")
  assert.equal(pdfBytes(pdf), pdf)
  const wrapped = Buffer.from(JSON.stringify({ binaryFile: `data:application/pdf;base64,${pdf.toString("base64")}` }))
  assert.equal(pdfBytes(wrapped).toString(), "%PDF-1.7 hello")
  assert.throws(() => pdfBytes(Buffer.from("<html>")), /not a PDF/)
})

test("the template file the drafting route sends exists", () => {
  assert.ok(existsSync(new URL("../docs/claude-project/France_AI_Radar_Startup_Template.md", import.meta.url)))
})
