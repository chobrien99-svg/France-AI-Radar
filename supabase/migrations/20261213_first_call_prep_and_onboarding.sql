-- First-call preparation on Radar profiles, and onboarding call requests.
--
-- 1. Three optional text fields on organization_profiles, written by editors
--    (one item per line). They appear on a startup's page under
--    "First-call preparation", gated like the investor brief.
-- 2. is_public_sample marks profiles editors approve as sample briefings.
--    Every signed-in account (free Reader included) can read them in full;
--    the one with the most recent strong signal is public at /sample-brief.
-- 3. onboarding_requests: walkthrough requests and the optional pre-call
--    questionnaire at /walkthrough (booking itself happens on the hosts'
--    scheduling pages). The two "interest" answers test product ideas that
--    are not built: founder qualification calls and pipeline/workflow tools. Staff-only: RLS on with no policies, so only the server
--    (service role) can read or write it.
--
-- Rollback: supabase/rollbacks/20261213_first_call_prep_and_onboarding.sql

ALTER TABLE public.organization_profiles
  ADD COLUMN IF NOT EXISTS known_facts text,
  ADD COLUMN IF NOT EXISTS open_questions text,
  ADD COLUMN IF NOT EXISTS first_call_questions text,
  ADD COLUMN IF NOT EXISTS is_public_sample boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.onboarding_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  host text CHECK (host IN ('chris', 'helen', 'either')),
  source text,
  firm text,
  role text,
  firm_type text,
  stages text[] NOT NULL DEFAULT '{}',
  sectors text,
  current_sourcing text,
  first_call_trigger text,
  founder_qualification_interest text,
  workflow_interest text,
  availability text,
  notes text
);

CREATE INDEX IF NOT EXISTS onboarding_requests_created_idx ON public.onboarding_requests (created_at DESC);

ALTER TABLE public.onboarding_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.onboarding_requests FROM anon, authenticated;
