-- First-call preparation on Radar profiles, and onboarding call requests.
--
-- 1. Three optional text fields on organization_profiles, written by editors
--    (one item per line). They appear on a startup's page under
--    "First-call preparation", gated like the investor brief.
-- 2. is_showcase marks the one editorially chosen profile that every signed-in
--    account can read in full before paying (/sample-brief points to it).
--    At most one profile can be the showcase.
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
  ADD COLUMN IF NOT EXISTS is_showcase boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS organization_profiles_one_showcase
  ON public.organization_profiles ((true)) WHERE is_showcase;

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
