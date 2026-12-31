-- Founders to watch, step 2: the subscriber listing (built, NOT switched on).
--
-- 1. An editor writes the public card for a watched candidate (a one-line
--    description, the people and lab exactly as they should appear) and marks
--    it "listed". Nothing is ever copied automatically from the source data,
--    LinkedIn or staff notes: subscribers only see what the editor typed, plus
--    the candidate's stage and its public award evidence.
-- 2. Subscribers can follow a listed card and get one email when its stage
--    moves forward.
--
-- Subscribers see nothing until the site-wide switch FOUNDERS_TO_WATCH_PUBLIC=on
-- is set in Vercel. Until then only admins see a preview.
--
-- Touches only France AI Radar staff tables (detection_candidates) and adds one
-- new table. No Navigator code reads either (checked 31 Dec 2026: the Navigator
-- repo only names detection_candidates in docs/entity-search/SPEC.md).
-- Nothing is written to people, organizations or signals. No RLS change on
-- existing tables.
--
-- Additive only, safe to run twice. Requires 20261215_founder_watch_stage.sql.
-- Rollback: supabase/rollbacks/20261231_founders_to_watch_listing.sql

ALTER TABLE detection_candidates
  ADD COLUMN IF NOT EXISTS listing_headline TEXT,      -- e.g. "AI segmentation of brain MRI"
  ADD COLUMN IF NOT EXISTS listing_people TEXT,        -- e.g. "J. Martin, PhD (i-PhD laureate)"
  ADD COLUMN IF NOT EXISTS listing_lab TEXT,           -- e.g. "ICM, Paris"
  ADD COLUMN IF NOT EXISTS listed_at TIMESTAMPTZ;      -- NULL = not on the subscriber list

CREATE INDEX IF NOT EXISTS idx_detection_candidates_listed
  ON detection_candidates (listed_at DESC)
  WHERE listed_at IS NOT NULL;

-- Who follows which listed card. last_notified_at stops the same stage
-- change being emailed twice.
CREATE TABLE IF NOT EXISTS founder_watch_follows (
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  candidate_id UUID NOT NULL REFERENCES detection_candidates(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_notified_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, candidate_id)
);
CREATE INDEX IF NOT EXISTS idx_founder_watch_follows_candidate ON founder_watch_follows (candidate_id);

-- Server-only, like the other detection tables: RLS on and no policies, so
-- only the service-role client (the site's server code) can read or write.
ALTER TABLE founder_watch_follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON founder_watch_follows FROM anon, authenticated;
