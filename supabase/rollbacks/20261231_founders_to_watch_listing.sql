-- Rollback for 20261231_founders_to_watch_listing.sql: removes the subscriber
-- listing fields and follows. Listing history stays in candidate_events
-- (action 'listing_changed').
DROP TABLE IF EXISTS founder_watch_follows;
DROP INDEX IF EXISTS idx_detection_candidates_listed;
ALTER TABLE detection_candidates DROP COLUMN IF EXISTS listed_at;
ALTER TABLE detection_candidates DROP COLUMN IF EXISTS listing_lab;
ALTER TABLE detection_candidates DROP COLUMN IF EXISTS listing_people;
ALTER TABLE detection_candidates DROP COLUMN IF EXISTS listing_headline;
