# Claude Project: startup drafting and import

**Files**
- `France_AI_Radar_Startup_Template.md`: the file to upload into the Claude Project's files. Generated; do not edit by hand.
- `template-source.md`: the instructions and output format (Parts 1–3). Edit this one.
- `sectors.json`: sector names as in the `sectors` table.

**Drafting inside the site (no Claude Project needed).** Admin › Startups › Import now starts with *Draft from documents*: give a SIREN (the site reads the INPI register record and up to three public filed documents, statutes first), links, PDFs and/or pasted notes, then click *Write draft with Claude*. The site sends everything with `France_AI_Radar_Startup_Template.md` as the instructions (`lib/drafting/`), puts the reply in the import box and checks it automatically. The steps below are unchanged from there. Needs `ANTHROPIC_API_KEY` in Vercel; `DRAFT_MODEL` changes the model (default `claude-opus-5-6`). Uploaded PDFs go to the private `draft-documents` storage bucket and are deleted once drafted. Links from the signal desk can pre-fill the form: `/admin/startups/import?siren=…&name=…&url=…&candidate=<detection_candidates.id>`.

**Workflow (Claude Project, still works)**
1. In the Claude Project, upload a startup's documents and ask for a draft.
2. Claude returns a readable draft (sections A–R) and ends with a JSON import block (section S).
3. In the site, open **Admin › Startups › Import from Claude draft**, paste the reply (whole or just the block), click **Check draft**, review the problems and the preview, then click **Create draft startup**.

   **The company already exists** (often a thin record from the Navigator database, which shares the same tables): the check reports that the slug or SIREN is taken and offers **Update {name} instead**. That fills only the record's empty fields and adds the founders, signals, rounds, grants, programmes, legal entities, sectors, tags and technical terms it doesn't have yet. Nothing already filled is overwritten, the status is kept, and the company joins the Radar. Running it twice changes nothing the second time.
4. The startup is created as a **Draft** with its profile, technical classification and evidence, first-call preparation (what we know, what remains unverified, questions for a first call), founders, signals, grants, funding rounds, programs, legal entities and sectors. Review it in the editor, then publish. The *Sample briefing* checkbox is never set by an import: an editor ticks it by hand.

The import is all-or-nothing: if any write fails, everything it created is removed. It blocks on an already-used slug, warns on a similar name, website domain or SIREN, and links an existing founder profile when the LinkedIn URL matches. When a founder's name is already in the database (from the Radar or the Navigator), the Founders preview offers a choice: **Create a new profile** (the default) or **Use existing: Name (their companies)**. Choosing the existing one links it instead of creating a duplicate, and fills only that profile's empty fields (LinkedIn, bio…) from the draft; its name, URL and anything already written stay as they are. Values it cannot map (an unknown term, sector or dropdown value) are skipped and listed, never guessed.

**Keeping it in sync.** The importer (`lib/startup-import.ts`) checks drafts against the live vocabulary. After adding or retiring terms, layers or sectors, or changing the example (`tests/fixtures/startup-draft.example.json`), rebuild the template and re-upload it to the Claude Project:

```
python3 scripts/build-claude-template.py
npm test   # checks the template's example still imports cleanly
```
