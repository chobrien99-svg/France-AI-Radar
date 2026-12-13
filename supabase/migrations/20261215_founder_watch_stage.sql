-- Founders to watch, step 1 (staff only): an editor can place a candidate on a
-- founder stage (On the radar → Exploring → Building → Registered, or Cooling)
-- and every change is kept in the audit trail (candidate_events).
--
-- Touches only detection_candidates, a France AI Radar staff-only table. No
-- Navigator code reads it (checked 13 Dec 2026: the Navigator repo only names it
-- in docs/entity-search/SPEC.md). Nothing public changes: no RLS change, no
-- write to people, organizations or signals.
--
-- Additive only, safe to run twice. Requires 20261104_early_detection_foundation.sql.
-- Rollback: supabase/rollbacks/20261215_founder_watch_stage.sql

ALTER TABLE detection_candidates
  ADD COLUMN IF NOT EXISTS founder_stage TEXT
    CHECK (founder_stage IN ('on_radar', 'exploring', 'building', 'registered', 'cooling')),
  ADD COLUMN IF NOT EXISTS founder_stage_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_detection_candidates_founder_stage
  ON detection_candidates (founder_stage, founder_stage_at DESC)
  WHERE founder_stage IS NOT NULL;
