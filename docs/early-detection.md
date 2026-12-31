# Early detection (Phase 1)

The Radar can now look for possible founders **before they have a company**: research projects, competition laureates, PhD spinouts. Phase 1 is private. Nothing it finds reaches subscribers until an editor approves and publishes it, and publishing comes in a later phase.

The plan and the decisions behind it: [`docs/early-detection/phase-1-proposal.md`](early-detection/phase-1-proposal.md).

## How it works

1. **Sources** (Admin › Sources). Each source is read in full, and every item is kept as an unchangeable record. Reading the same item again adds nothing. If the publisher changes an item, the new version is stored next to the old one.
2. **Candidates** (Admin › Candidates). Each card shows the award edition (e.g. *i-PhD 2026*), and the queue can be filtered by edition year: for a yearly award, the latest cohort is the freshest signal, even though it arrived in the history import. Items that mention AI clearly become *candidates*: private investigation files. Each one shows why it surfaced, the evidence with links to the original, and the people, labs and institutions the source names.
3. **Identity.** People and labs are only *suggested matches* to records already in the database, ranked by name similarity. Common names often have several matches. Nothing is linked until an editor clicks **Same**. A person who isn't in the database stays private on the candidate (**Not in our database**). No new person, company or Radar listing is created automatically. Confirming also marks the source's identifiers (thesis number, lab RNSR code) as verified for that record. Undoing or changing a match reverses this: the link is removed and those identifiers are downgraded (*rejected* if the match was wrong, back to *proposed* on reopen), unless another confirmed match still backs them. If the publisher later corrects a name, affiliation or identifier, the candidate follows the latest version: affected decisions are undone and the person or lab goes back to *proposed* with the corrected details. A lab the source no longer names is removed. Each correction is logged in the candidate's history.
4. **Company verified** links the project to an existing startup or corporate (labs, investors and universities are refused). Moving the candidate out of that state removes the link and restores the project's earlier status.
5. **Brand, website, LinkedIn.** A project often uses a brand before it registers a company (i-PhD laureate TATOUAI trades as Izena). Editors add the brand name, website and LinkedIn page on the candidate page; the brand also shows in the queue. Addresses are tidied up (`izena.fr` becomes `https://izena.fr/`), the LinkedIn field only accepts linkedin.com pages, and every change is kept in the history. Like the rest of the candidate, these are private, and later source updates never overwrite them.
6. **Decision.** Editors move a candidate between New, Under review, Watching, Approved (not published), Company verified, Rejected and Merged. Every move, note and identity decision is kept in the candidate's history with who did it and when.
7. **Founders to watch** (staff only). On the candidate page, an editor can place the person behind a project on a founder stage: **1. On the radar** (fundable AI research, no sign of company intent), **2. Exploring** (award, incubator, pitch competition), **3. Building** (full time, company not registered yet), **4. Registered** (a company exists with them as an officer) or **Cooling** (evidence has gone quiet or points away). Setting a stage needs a short note of the public evidence behind it, and a tick confirming the project is AI-focused: AI focus is required to be on the list. The stage is separate from the review state above, can be removed at any time, and every change is kept in the history. The **Founders to watch** tab in Admin › Candidates lists everyone with a stage, filterable by stage. Rejected or merged candidates can't have a stage. Nothing here is shown to subscribers; don't record personal details seen on LinkedIn, only a neutral conclusion. Design note: [People to watch concept](https://claude.ai/artifact/DtYdCrqK7hQbo1pUVvho1k).
8. **Subscriber card** (built, switched off). For a candidate at Exploring, Building or Registered, the editor writes the card subscribers would see: a one-line description, the people exactly as they should appear, and optionally the lab. The page shows a preview. **Show to subscribers** lists it; **Take off the subscriber list** withdraws it. Subscribers see only that text, the stage with the date it was confirmed, the project's award evidence with source links, and the dates of its stage moves; never notes, scores, unconfirmed matches, contact details or anything from LinkedIn (email addresses, phone numbers and LinkedIn links are refused). On the radar and Cooling are never shown; moving a listed card to either, or rejecting or merging it, takes it off the list, and it must be listed again by hand. Subscribers (Professional, Enterprise) browse the list at `/database/founders-to-watch`, filter by stage, **Follow** a card and get one email when it moves stage (sent by the daily signal-alerts job). Explorer users see only that the list exists. The page is not indexed by search engines. **Nothing is visible to subscribers until `FOUNDERS_TO_WATCH_PUBLIC=on` is set in Vercel**; until then only admins see it, marked as a preview. Needs `supabase/migrations/20261231_founders_to_watch_listing.sql`.

Scores are there to sort the queue, not to decide:

- **AI relevance**: which AI terms the text uses (shown). One clear term (e.g. "apprentissage profond", "computer vision", "IA") puts it at 50%, the threshold for becoming a candidate. Related words ("algorithme", "robotique") add a little but can't reach the threshold on their own.
- **Evidence confidence**: how reliable the source is (an official government dataset is 90%).
- **Founding likelihood**: not assessed in Phase 1.

## Sources

Three yearly award lists from the Ministry of Higher Education and Research, all under Licence Ouverte 2.0 (commercial reuse allowed, with attribution). Many earlier laureates are already in the Navigator database, so the connectors suggest links to existing records (by SIREN first, then by name) and never create new ones.

| Source | Who wins | Candidates | Read from |
|---|---|---|---|
| **i-PhD** (`esr-iphd`) | PhD students and young doctors planning a deeptech startup | Projects (no company yet) | 2020 |
| **i-Lab** (`esr-ilab`) | Deeptech projects (*en émergence*, no company yet) and young companies (*création-développement*, usually with a SIREN) | Projects or companies | 2020 |
| **i-Nov** (`esr-inov`) | Innovation projects of existing startups and SMEs, with a France 2030 grant | Companies; the grant amount is kept as an award, never as a funding round | 2020 |

i-Lab's file includes laureates' gender and e-mail addresses: neither is stored. i-Nov's published SIREN is wrong for some rows, so a SIREN match there is only a suggestion. Older editions are skipped: they are already in the Navigator and are not early signals any more.

### i-PhD laureates

| | |
|---|---|
| Publisher | Ministère de l'Enseignement supérieur, de la Recherche et de l'Espace, with Bpifrance |
| Data | [fr-esr-laureats-concours-i-phd](https://data.enseignementsup-recherche.gouv.fr/explore/assets/fr-esr-laureats-concours-i-phd/), about 300 laureates since 2020 |
| Licence | Licence Ouverte 2.0: commercial reuse allowed, with attribution |
| What's kept | Year, result, laureate, project name and summary, lab and its national code (RNSR), institutions, incubator, tech-transfer office, thesis number. **Gender is not kept.** |
| Not in the data | An award date (only the year), any company registration. The Radar never assumes a laureate has incorporated. |

## Running it

- **The first read is a history import.** On Admin › Sources, click **Import history**. Every laureate found is stored, and the AI-relevant ones become candidates marked *History import*, so they are never presented as news.
- **History mode lasts until the import is complete.** If some items can't be read, the source stays in history mode: everything it reads is still marked as history, including items that are fixed later. The import completes when every unreadable item has either been read correctly on a later run, or been dismissed with **Dismiss unreadable** (if the publisher later fixes a dismissed item in a way the Radar can't recognise, it will appear as a new find). The Sources page shows whether the import is complete.
- **Later reads** (**Read now**, or the daily read) mark only genuinely new or changed items as new finds. A candidate from the history import whose source item changes afterwards becomes a new find too. It moves under *New finds only*, gets the *New find* badge and rises to the top: the queue is sorted by latest evidence.
- **Automatic reads.** A job runs every night at 02:47 UTC, only if `EARLY_DETECTION_ENABLED=1` is set in Vercel (off by default). It reads each source switched on when it is due: the three award lists are yearly, so each is checked **weekly** (`checkEveryDays` in its connector). A source whose history import isn't complete is read every night until it is. Admin › Sources shows each source's schedule and next check. **Read now** always reads straight away.
- **Large history imports.** A read stops building candidates after about 4 minutes (the server's limit is 5) and says how many items are left. Click **Read now** again, or let the nightly read finish them; they stay marked as history either way, and the history import isn't complete until they are done.
- **Failures.** A download is tried 3 times before the read is logged as failed. Items that can't be read are listed on the Sources page and tried again on the next read. A source that keeps failing is flagged in red on both pages.

## Data and access

- **Migrations:** `supabase/migrations/20261104_early_detection_foundation.sql`, `20261105_early_detection_history_state.sql`, `20261106_project_brand_links.sql` `20261214_ilab_inov_sources.sql` (registers i-Lab and i-Nov, switched off) and `20261215_founder_watch_stage.sql` (founder stage on candidates), each with a rollback in `supabase/rollbacks/`. Tests: `npm run test:db`.
- **Access:** all 12 tables are staff-only. Row-level security is on with no policies, and the public and logged-in roles have no access, so only the server (admin pages and the daily read) can use them.
- **Awards** are stored separately from funding rounds. A prize or grant is never an equity round.
- **Navigator:** the connectors only *read* Navigator tables (`programs`, `program_editions`, `organizations`, `legal_entities`) to suggest matches. Everything they write goes to the staff-only tables above.
- **Code:** `lib/connectors/` (reading sources), `lib/detection/` (relevance, candidates, review actions), `app/admin/candidates`, `app/admin/sources`.

## Adding a source

1. Write a connector in `lib/connectors/` following `lib/connectors/types.ts`. It needs a stable `externalId` per item, what to store, what to propose as a candidate, and how often to check (`checkEveryDays`). Opendatasoft datasets can use the helpers in `lib/connectors/ods.ts`.
2. Register it in `lib/connectors/registry.ts`.
3. Insert its row in `detection_sources`: owner, licence, whether commercial use is allowed, update rhythm.
4. Add a test with a synthetic sample file, like `tests/early-detection.test.mjs`.
