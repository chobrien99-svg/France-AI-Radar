-- INPI's company register (RNE) as a signal monitoring source: documents
-- filed, new officers, capital changes and closure, read free of charge
-- from the INPI API. Replaces the paid Pappers record reads.
-- How it works: docs/signal-monitoring.md
--
-- Only adds: one allowed value for signal_candidates.source and two columns
-- on monitoring_state (a Radar-only table). The Navigator's Atlas loader
-- writes 'bodacc' drafts, which stay allowed.
--
-- Requires 20261029_pappers_monitoring.sql. Safe to run twice.
-- Rollback: supabase/rollbacks/20261216_inpi_monitoring.sql

-- Drafts found through INPI are labelled 'inpi'.
ALTER TABLE signal_candidates DROP CONSTRAINT IF EXISTS signal_candidates_source_check;
ALTER TABLE signal_candidates ADD CONSTRAINT signal_candidates_source_check
  CHECK (source IN ('bodacc', 'press_rss', 'google_news', 'pappers', 'inpi'));

-- When each startup's INPI record was last read, and what it said, so the
-- next read can spot a capital change, a new officer or a closure.
ALTER TABLE monitoring_state ADD COLUMN IF NOT EXISTS last_inpi_at TIMESTAMPTZ;
ALTER TABLE monitoring_state ADD COLUMN IF NOT EXISTS inpi_seen JSONB;
