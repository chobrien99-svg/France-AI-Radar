// Validation for the walkthrough questionnaire (POST /api/walkthrough).
// Pure, so it can be tested without a database.

export const FIRM_TYPES = ["VC fund", "Corporate VC", "Angel or angel network", "Family office", "Accelerator or programme", "Other"] as const
export const STAGES = ["Pre-seed", "Seed", "Series A", "Series B+"] as const
export const FOUNDER_QUALIFICATION = [
  "Yes, I would pay for it",
  "Interesting, not sure",
  "No, I do that myself",
] as const
export const WORKFLOW = [
  "Keep my pipeline in the Radar",
  "Send briefs to my CRM",
  "Neither: briefs and alerts are enough",
  "Not sure yet",
] as const
export const HOSTS = ["chris", "helen", "either"] as const

export type WalkthroughRequest = {
  full_name: string
  email: string
  host: (typeof HOSTS)[number] | null
  source: string | null
  firm: string | null
  role: string | null
  firm_type: string | null
  stages: string[]
  sectors: string | null
  current_sourcing: string | null
  first_call_trigger: string | null
  founder_qualification_interest: string | null
  workflow_interest: string | null
  availability: string | null
  notes: string | null
}

const text = (v: unknown, max: number) => {
  if (typeof v !== "string") return null
  const t = v.trim()
  return t ? t.slice(0, max) : null
}
const oneOf = <T extends readonly string[]>(v: unknown, list: T): T[number] | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : null

/** Returns the cleaned request, or an error message for the visitor. */
export function parseWalkthroughRequest(body: unknown): { ok: true; value: WalkthroughRequest } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>
  const full_name = text(b.full_name, 120)
  const email = text(b.email, 200)
  if (!full_name) return { ok: false, error: "Please add your name." }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Please add a valid email address." }
  const stages = Array.isArray(b.stages) ? b.stages.filter((s): s is string => (STAGES as readonly string[]).includes(s as string)) : []
  return {
    ok: true,
    value: {
      full_name,
      email: email.toLowerCase(),
      host: oneOf(b.host, HOSTS),
      source: text(b.source, 60),
      firm: text(b.firm, 160),
      role: text(b.role, 120),
      firm_type: oneOf(b.firm_type, FIRM_TYPES),
      stages: [...new Set(stages)],
      sectors: text(b.sectors, 300),
      current_sourcing: text(b.current_sourcing, 2000),
      first_call_trigger: text(b.first_call_trigger, 2000),
      founder_qualification_interest: oneOf(b.founder_qualification_interest, FOUNDER_QUALIFICATION),
      workflow_interest: oneOf(b.workflow_interest, WORKFLOW),
      availability: text(b.availability, 500),
      notes: text(b.notes, 2000),
    },
  }
}
