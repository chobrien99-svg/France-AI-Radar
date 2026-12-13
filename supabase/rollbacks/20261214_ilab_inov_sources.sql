-- Rollback for 20261214_ilab_inov_sources.sql: removes the i-Lab and i-Nov
-- sources and everything read from them (records, runs, failures cascade).
-- Candidates built from them stay, with their evidence links removed; delete
-- those by hand in Admin › Candidates if wanted.
DELETE FROM detection_sources WHERE slug IN ('esr-ilab', 'esr-inov');
