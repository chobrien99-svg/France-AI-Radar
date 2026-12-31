-- Rollback for 20270102_anr_bodacc_sources.sql: removes the ANR and BODACC
-- creation sources and everything read from them (records, runs, failures
-- cascade). Candidates built from them stay, with their evidence links
-- removed; delete those by hand in Admin › Candidates if wanted.
DELETE FROM detection_sources WHERE slug IN ('anr-projects', 'bodacc-ai-creations');
