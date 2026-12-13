-- Rollback for supabase/migrations/20261213_first_call_prep_and_onboarding.sql.
-- Drops the onboarding requests (their answers are lost) and the three
-- first-call fields (their text is lost).
DROP TABLE IF EXISTS public.onboarding_requests;
DROP INDEX IF EXISTS public.organization_profiles_one_showcase;
ALTER TABLE public.organization_profiles
  DROP COLUMN IF EXISTS is_showcase,
  DROP COLUMN IF EXISTS known_facts,
  DROP COLUMN IF EXISTS open_questions,
  DROP COLUMN IF EXISTS first_call_questions;
