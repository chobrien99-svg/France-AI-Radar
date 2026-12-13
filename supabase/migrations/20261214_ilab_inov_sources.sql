-- Early detection: register two more yearly award lists as sources, i-Lab and
-- i-Nov (same publisher and licence as i-PhD). Both start switched off: an
-- admin imports their history and switches them on in Admin › Sources.
--
-- Touches only detection_sources, a France AI Radar staff-only table (no
-- Navigator code reads it). No Navigator table is changed; the connectors only
-- read programs, program_editions, organizations and legal_entities to suggest
-- matches, and every match waits for an editor.
--
-- Additive only, safe to run twice. Requires 20261104_early_detection_foundation.sql.
-- Rollback: supabase/rollbacks/20261214_ilab_inov_sources.sql

INSERT INTO detection_sources (slug, name, owner, url, access_method, license, license_url, commercial_use_ok, cadence, notes)
VALUES
(
  'esr-ilab',
  'i-Lab innovation competition laureates',
  'Ministère de l''Enseignement supérieur, de la Recherche et de l''Espace (with Bpifrance)',
  'https://data.enseignementsup-recherche.gouv.fr/explore/dataset/fr-esr-laureats-concours-national-i-lab/',
  'Opendatasoft CSV export (full file, about 4,000 rows since 1999; editions from 2020 are read)',
  'Licence Ouverte / Open Licence 2.0 (Etalab)',
  'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
  true,
  'Yearly, after each edition (last update seen: December 2026)',
  'Deeptech startup competition, about 70 laureates a year. "En émergence" laureates are projects without a company; "création-développement" laureates have a young company (usually with a SIREN). Older laureates are already in the Navigator database. Gender and e-mail addresses in the file are not stored.'
),
(
  'esr-inov',
  'i-Nov innovation competition laureates',
  'Ministère de l''Enseignement supérieur, de la Recherche et de l''Espace (with Bpifrance and ADEME)',
  'https://data.enseignementsup-recherche.gouv.fr/explore/dataset/fr-esr-laureats-concours-i-nov/',
  'Opendatasoft CSV export (full file, about 750 rows since 2018; waves from 2020 are read)',
  'Licence Ouverte / Open Licence 2.0 (Etalab)',
  'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
  true,
  'Irregular, after each funding wave (last update seen: November 2025)',
  'France 2030 grants for innovation projects of startups and SMEs: every laureate is an existing company. The published SIREN is wrong for some rows, so a SIREN match is a suggestion only.'
)
ON CONFLICT (slug) DO NOTHING;
