// ------------------------------------------------------------------
// One vocabulary for how strong a signal is, what it means for an
// investor, and how a file moves from "early signal" to "first call".
// Used by the profile page, the sample brief and the How it works page.
// ------------------------------------------------------------------

/** The site's positioning, used word for word on public pages. */
export const TAGLINE = "Beyond the signal. Know who’s worth the call."
export const POSITIONING =
  "France AI Radar identifies emerging French AI startups and turns early evidence into researched intelligence briefings—helping investors understand the founders, technology, and opportunity before their first conversation."

export type StrengthLevel = { value: 1 | 2 | 3 | 4 | 5; label: string; meaning: string }

/** Signal strength as stored in `signals.strength` (1 weak … 5 major). */
export const STRENGTH_LEVELS: StrengthLevel[] = [
  { value: 1, label: "Background", meaning: "Routine or administrative, such as approved accounts or a minor statutes update. Context only." },
  { value: 2, label: "Minor", meaning: "Worth knowing, but it doesn't change the picture on its own: a conference talk, a press mention." },
  { value: 3, label: "Notable", meaning: "Real movement: a product launch, a partnership, a programme selection, a key hire." },
  { value: 4, label: "Strong", meaning: "Changes the investment picture: a capital increase, a senior hire, a major customer, a patent on the core product." },
  { value: 5, label: "Major", meaning: "Time-sensitive: a round in progress or just closed, a founder leaving, an acquisition or insolvency." },
]

/** The level for a stored strength; missing or out-of-range values read as "Notable" (the monitoring default). */
export function strengthLevel(strength: number | null | undefined): StrengthLevel {
  const n = typeof strength === "number" && Number.isFinite(strength) ? Math.min(5, Math.max(1, Math.round(strength))) : 3
  return STRENGTH_LEVELS[n - 1]
}

/** What a signal type usually tells an investor (keys are `signal_type` values). */
export const SIGNAL_RELEVANCE: Record<string, string> = {
  fundraising: "Sets the timing of an approach: who is already on the cap table and when the next window opens.",
  key_hire: "Shows where the company is investing. Senior hires often come just before or just after a raise.",
  hiring_surge: "Headcount growth usually means fresh capital or real revenue. Check which.",
  talent_move: "Talent arriving from Big Tech or a lab is a read on the team's pull.",
  pivot: "The thesis changed. Earlier signals may no longer apply.",
  patent_filing: "Defensible technology. Check whether it covers the core product.",
  patent_ip: "Defensible technology. Check whether it covers the core product.",
  regulatory: "A regulatory step can open or close a market. Often a gating milestone.",
  restructuring: "Legal or capital changes. Often groundwork for a round, sometimes a warning.",
  advisory_formation: "Who the founders bring in shows who they are trying to convince.",
  new_product: "Moves from research to market. A first read on traction.",
  product_launch: "Moves from research to market. A first read on traction.",
  partnership: "Validation from a buyer or distributor. Check whether it is paid.",
  expansion: "New market or site. Usually needs capital.",
  open_source: "Developer adoption as a leading indicator.",
  award: "Third-party selection. Useful for very early files, weak on its own.",
  conference: "Visibility. Weak on its own.",
  media_mention: "Visibility. Weak on its own.",
  founder_departure: "Team risk. Read before any approach.",
  incorporation: "The first legal trace. The clock starts here.",
}

export function signalRelevance(type: string): string | null {
  return SIGNAL_RELEVANCE[type] ?? null
}

// ------------------------------------------------------------------
// From early signal to first call
// ------------------------------------------------------------------

export type ReadinessStage = "early" | "building" | "first_call"

export const READINESS: Record<ReadinessStage, { step: number; label: string; meaning: string; action: string }> = {
  early: {
    step: 1,
    label: "Early signal",
    meaning: "A first trace: an incorporation, an award, a research project, one public mention.",
    action: "Watch. Set an alert so the next signal reaches you.",
  },
  building: {
    step: 2,
    label: "Building evidence",
    meaning: "Several signals point the same way, or one notable signal in the past year.",
    action: "Research. Read the brief and note what is still unverified.",
  },
  first_call: {
    step: 3,
    label: "First-call ready",
    meaning: "A strong signal in the past six months and a researched brief on file.",
    action: "Reach out. The brief gives you why they matter and what to ask.",
  },
}

export type ReadinessInput = {
  signals: { signal_date: string | null; strength: number | null }[]
  /** An editor-reviewed investor brief exists for the company */
  hasBrief: boolean
  now?: Date
}

const DAY = 86_400_000

/**
 * Where a file stands on the path from first trace to first call.
 * - first_call: a strength ≥ 4 signal in the last 183 days, and a brief.
 * - building: two or more signals in the last 365 days, or one ≥ 3 in that time,
 *   or a strong recent signal without a brief yet.
 * - early: anything else.
 */
export function readinessFor({ signals, hasBrief, now = new Date() }: ReadinessInput): ReadinessStage {
  const age = (d: string | null) => (d ? (now.getTime() - new Date(d).getTime()) / DAY : Infinity)
  const lastYear = signals.filter((s) => age(s.signal_date) <= 365)
  const strongRecent = signals.some((s) => age(s.signal_date) <= 183 && (s.strength ?? 0) >= 4)
  if (strongRecent && hasBrief) return "first_call"
  if (strongRecent || lastYear.length >= 2 || lastYear.some((s) => (s.strength ?? 0) >= 3)) return "building"
  return "early"
}
