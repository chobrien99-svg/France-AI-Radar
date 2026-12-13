export type SignalStrength = "positive" | "warning" | "risk" | "neutral"

/** Legacy single layer (organizations.technology_layer), kept during the move to the technical taxonomy */
export type TechnologyLayer =
  | "infrastructure"
  | "model"
  | "application"
  | "tooling"
  | "data"
  | "other"

export type ProductModality = "software" | "hardware" | "hybrid"

export type FundraisingStatus =
  | "preparing_for_fundraising"
  | "likely_raising_within_12_months"
  | "not_currently_raising"
  | "unknown"

export type VentureTag = {
  id: string
  tag: string
  strength: number
}

/** Map numeric tag strength to display label */
export function tagStrengthLabel(strength: number): SignalStrength {
  if (strength === 5) return "positive"
  if (strength === 1) return "risk"
  if (strength === 3) return "neutral"
  return "neutral"
}

export type OrganizationProfile = {
  investor_brief: string | null
  analyst_note: string | null
  product_description: string | null
  target_market: string | null
  competitive_landscape: string | null
  current_strategy: string | null
  business_model_hypothesis: string | null
  technical_thesis: string | null
  fundraising_signal_summary: string | null
  est_next_raise: string | null
  entity_complexity: string | null
  // First-call preparation (one item per line)
  known_facts?: string | null
  open_questions?: string | null
  first_call_questions?: string | null
  /** The editorially chosen example every signed-in account can read in full */
  is_showcase?: boolean
  // Technical taxonomy (single-select values; labels in lib/taxonomy.ts)
  ai_product_role: string | null
  technology_positioning: string | null
  technology_maturity: string | null
  technology_differentiation: string | null
}

export type City = {
  id: string
  name: string
}

export type Venture = {
  id: string
  name: string
  slug: string
  description: string | null
  city_id: string | null
  country: string
  founded_date: string | null
  first_seen_at: string | null

  // Technology classification
  technology_layer: TechnologyLayer | null

  // Fundraising
  total_raised_eur: number | null
  last_round: string | null
  fundraising_status: FundraisingStatus

  // Contact & web presence
  email: string | null
  phone: string | null
  website: string | null
  linkedin_url: string | null

  // Denormalised
  signal_count: number
  last_signal_date: string | null
  updated_at: string | null

  // Joined relations
  cities: City | null
  organization_tags: VentureTag[]
  organization_profiles: OrganizationProfile | OrganizationProfile[] | null
}

export type Founder = {
  id: string
  full_name: string
  slug: string | null
  role: string | null
  bio: string | null
  linkedin_url: string | null
  previous_exits: number
  big_tech_employer: string | null
  academic_lab: string | null
  has_phd: boolean
  is_repeat_founder: boolean
  has_big_tech_background: boolean
}

export type VentureFounder = {
  organization_id: string
  person_id: string
  role: string | null
  people: Founder
}

export type FounderVenture = {
  person_id: string
  venture_name: string
  role: string | null
  start_year: number | null
  end_year: number | null
  outcome: string | null
}

export type VentureRelationship = {
  id: string
  parent_venture_id: string | null
  child_venture_id: string
  relationship_type: string
  description: string | null
}

export type Signal = {
  id: string
  organization_id: string
  signal_date: string
  signal_type: string
  strength: number
  title: string
  description: string | null
}

/** Map numeric signal strength to display label */
export function signalStrengthLabel(strength: number): SignalStrength {
  if (strength >= 4) return "positive"
  if (strength >= 3) return "neutral"
  if (strength <= 1) return "risk"
  return "warning"
}

export type VentureEvent = {
  id: string
  organization_id: string
  event_date: string
  event_type: string
  strength: SignalStrength
  title: string
  description: string | null
}

export type Product = {
  id: string
  organization_id: string
  name: string
  description: string | null
  product_type: string | null
  modality: ProductModality
  status: string
}

export type LegalEntity = {
  id: string
  organization_id: string
  legal_name: string
  legal_form: string | null
  siren: string | null
  siret: string | null
  capital_eur: number | null
  incorporation_date: string | null
  registered_city: string | null
  is_primary: boolean
}

export type Profile = {
  id: string
  email: string | null
  full_name: string | null
  subscription_tier: "explorer" | "professional" | "enterprise"
  subscription_status: string
  stripe_customer_id: string | null
  subscription_period_end: string | null
}

// Backward-compat aliases (remove once all UI is updated)
export type Startup = Venture
export type StartupBadge = VentureTag
