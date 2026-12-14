-- Rollback for 20261215_founder_watch_stage.sql: removes the founder stage
-- columns. The stage history stays in candidate_events (action 'stage_changed').
DROP INDEX IF EXISTS idx_detection_candidates_founder_stage;
ALTER TABLE detection_candidates DROP COLUMN IF EXISTS founder_stage_at;
ALTER TABLE detection_candidates DROP COLUMN IF EXISTS founder_stage;
