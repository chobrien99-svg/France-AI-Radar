-- Rollback for supabase/migrations/20261216_inpi_monitoring.sql
--
-- Deletes the drafts found through INPI (approved ones already live in the
-- signals table and are kept), then removes the INPI columns.
-- This file lives outside supabase/migrations on purpose so it is never
-- applied automatically.

DELETE FROM signal_candidates WHERE source = 'inpi';
ALTER TABLE signal_candidates DROP CONSTRAINT IF EXISTS signal_candidates_source_check;
ALTER TABLE signal_candidates ADD CONSTRAINT signal_candidates_source_check
  CHECK (source IN ('bodacc', 'press_rss', 'google_news', 'pappers'));
ALTER TABLE monitoring_state DROP COLUMN IF EXISTS last_inpi_at;
ALTER TABLE monitoring_state DROP COLUMN IF EXISTS inpi_seen;
