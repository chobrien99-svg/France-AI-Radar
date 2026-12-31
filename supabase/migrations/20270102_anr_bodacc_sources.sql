-- Early detection: register two more sources, both open data with no login.
--   anr-projects         ANR research grants: small French companies named in
--                        an AI research project (weekly check).
--   bodacc-ai-creations  BODACC creation notices: companies registered in the
--                        last weeks whose declared activity mentions AI
--                        (nightly check).
-- Both start switched off: an admin imports their history and switches them
-- on in Admin › Sources.
--
-- Touches only detection_sources, a France AI Radar staff-only table (no
-- Navigator code reads it). No Navigator table is changed; the connectors only
-- read organizations and legal_entities to suggest matches, and every match
-- waits for an editor.
--
-- Additive only, safe to run twice. Requires 20261104_early_detection_foundation.sql.
-- Rollback: supabase/rollbacks/20270102_anr_bodacc_sources.sql

INSERT INTO detection_sources (slug, name, owner, url, access_method, license, license_url, commercial_use_ok, cadence, notes)
VALUES
(
  'anr-projects',
  'ANR research grants: small companies in AI projects',
  'Agence nationale de la recherche (ANR)',
  'https://www.data.gouv.fr/datasets/60ca2086030c7b7e52e2c02e/',
  'data.gouv.fr Tabular API (projects and partners files, ANR_01); projects decided this year and last year are read',
  'Licence Ouverte / Open Licence 2.0 (Etalab)',
  'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
  true,
  'A few times a year (last update seen: 2 December 2026)',
  'Only small companies (PME) based in France that are partners in a project whose title or abstract names AI outright. Keeps the company''s share of the grant, its scientific lead (name and ORCID, as published) and the lab partners. Foreign partners of European calls are left out.'
),
(
  'bodacc-ai-creations',
  'New AI companies (BODACC creation notices)',
  'Direction de l''information légale et administrative (DILA)',
  'https://bodacc-datadila.opendatasoft.com/explore/dataset/annonces-commerciales/',
  'Opendatasoft API, creation notices whose text mentions an AI phrase; first read goes back 45 days, later reads from a few days before the last notice seen',
  'Licence Ouverte / Open Licence 2.0 (Etalab)',
  'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
  true,
  'Every working day',
  'Companies only: notices about sole traders name a private person and are skipped. Expect about ten a day, many of them consultancies or trainers; those are flagged in the reason shown. Covers the same ground as the Pappers keyword e-mail alerts.'
)
ON CONFLICT (slug) DO NOTHING;
