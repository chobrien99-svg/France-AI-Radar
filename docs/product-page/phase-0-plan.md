# Product page: Phase 0 audit and implementation plan

Track 1 (Onboarding & Marketing), P0. Written 13 December 2026 in answer to the "Product Page: Engineering & Content Handoff" specification.

**Status.** Nothing in this plan has been deployed. Code from the earlier priorities in this session is on branch `claude/gracious-heisenberg-amlu6p`, unmerged. Its database migration has not been run. Section 0 lists what that code does and which parts need approval under the specification's rules.

---

## Decisions taken on 13 December (supersede the options below)

| Question | Decision | Built as |
|---|---|---|
| Free tier | Separate free account, named **Reader**. Explorer stays the €9/month plan. | `FREE_TIER_LABEL` in `lib/subscription.ts` (one place to rename). Nav badge, account page, signup, pricing and welcome email say Reader for signed-in accounts without a plan (they used to say "Explorer"). |
| Headline | "Discover earlier. Understand more. Make the right call." + "France AI Radar turns early signals from France's innovation ecosystem into researched company briefings, helping investors identify emerging opportunities and decide where to focus their attention." | `TAGLINE`, `POSITIONING` in `lib/signal-strength.ts`; homepage hero and How it works. |
| Public sample | No account. Real, editor-approved, refreshed as stronger or newer evidence arrives. | Editors tick **Approved as a sample briefing** on any profile (a pool). `/sample-brief` renders the pool member with the most recent strong signal (strength 4–5), in full, with the same components as profiles, minus email, phone and legal-entity notes; `noindex`. The route takes no parameter, so nothing outside the pool can be requested. Unticking withdraws a profile immediately. |
| Journey | 1 landing → 2 public sample → 3 choice (Reader / walkthrough / Enterprise) → 4 registration → 5 guided activation → 6 booking calendar | 1 `/` · 2 `/sample-brief` · 3 `NextStepChoice` at the end of the sample (and homepage CTA) · 4 existing signup, now landing on `/start` · 5 `/start`: strongest approved samples (Reader opens them in full), walkthrough, plans · 6 `BookingCalendar`: the hosts' scheduling pages embedded on `/start` and `/walkthrough`. Enterprise enquiries: `/walkthrough?topic=enterprise`. |
| Founder qualification | Not on public pages. | Removed from How it works; kept as one questionnaire question to test interest. |

Also decided: the product page lives at `/product` (`/how-it-works` redirects there), and the public sample is never indexed (robots meta and an `X-Robots-Tag: noindex` header).

Still open: booking provider and the two scheduling links; which profiles to approve as samples; the notification address.

The snapshot approach in section 5 was not built: with a rotating, editor-approved pool, the public route renders the live approved profile through an allowlist of sections instead. A snapshot can still be added if editors want to freeze what is shown.

---

## 0. Work already on the branch (before the specification arrived)

The specification arrived after the first four priorities had been partly built. The work is kept on the branch so it can be reviewed, reused or dropped.

| Built | Where | Fits the spec? | Needs approval? |
|---|---|---|---|
| Product explanation page: positioning, 5-step workflow, live excerpts from the showcase brief, product layers, signal-strength scale, readiness ladder, "alongside discovery platforms" | `app/product/page.tsx` | Covers spec sections 1, 3, 4 and 7 in part. Becomes `/product` (section 2 below). | Copy, yes |
| Signal strength shown on every timeline entry (1–5 meter + label + "why it matters to an investor") and a "Readiness" stage on each profile (Early signal → Building evidence → First-call ready) | `lib/signal-strength.ts`, `components/radar/strength-meter.tsx`, `app/startup/[slug]/page.tsx` | Priority 4. Out of the product-page spec, but uses scores already stored; no scoring change. | Yes: visible change on every profile |
| First-call preparation section on profiles (What we know / What remains unverified / Questions for a first call), edited in Admin | `components/radar/first-call.tsx`, admin form and save routes, 3 new columns | Matches spec "Outstanding questions, where applicable" | **Yes: database change** |
| Showcase flag: an editor marks one published profile; `/sample-brief` points to it; **signed-in accounts without a plan can read it in full** | `lib/showcase.ts`, admin checkbox, `app/startup/[slug]/page.tsx` | Partly. The spec wants the sample readable **without an account**, through a separate snapshot route, and no change to profile-route entitlements. See section 5. | **Yes: entitlement + database change.** Recommend replacing. |
| "Book a 10-minute Radar walkthrough" page with a host choice (Chris / Helen, links set by environment variables), optional pre-call questionnaire saved to the database and emailed to the team; Admin › Walkthroughs | `app/walkthrough`, `app/api/walkthrough`, `lib/walkthrough*.ts`, `app/admin/walkthroughs` | Matches spec section 16. | **Yes: database change**; booking provider and URLs |
| Signup page explains the free account; new accounts land on the example brief; post-signup "next steps" | `app/auth/signup/page.tsx`, `components/auth/google-sign-in-button.tsx` | Changes the landing page after confirmation only; auth itself untouched. | Yes (spec section 17) |
| Welcome email links to the example brief and the walkthrough; account page has a walkthrough card | `lib/welcome-email.ts`, `app/account/page.tsx` | Matches spec section 16 "future reuse". | Copy |
| Homepage hero, "Why" section and final CTA rewritten; nav gains "How it works"; logged-out button reads "Free account" | `app/page.tsx`, `components/app-nav.tsx` | Overlaps the product page. | Copy |
| Pricing FAQ: data-sources answer corrected (it claimed LinkedIn and job-posting monitoring, which `docs/signal-monitoring.md` says don't run); "different from Crunchbase/Dealroom" reframed as complementary | `app/pricing/page.tsx` | Matches spec "do not disparage competitors" and "claims reflect operations". | Copy |

Migration file (not run): `supabase/migrations/20261213_first_call_prep_and_onboarding.sql`, rollback in `supabase/rollbacks/`. **Deploying the branch before running the migration would break saving startups in Admin** (the form now sends the new fields). Tests: `tests/signal-strength.test.mjs`, `tests/first-call.test.mjs`, `tests/walkthrough-request.test.mjs` (all pass; one older signal-alerts test fails with or without these changes).

---

## 1. Assessment of the existing product and marketing pages

| Page | Today | Gap against the spec |
|---|---|---|
| `/` (homepage) | Dark hero with live stats, map and radar animation; "Why the Radar"; 3 anonymous cards of recently added startups; CTA to pricing. "View sample report" linked to the most recently active real profile. | That "sample" is a normal profile: for a visitor without a plan, nearly everything is blurred, so no one could see a complete brief before paying. No product explanation, methodology or booking. |
| `/startup/[slug]` | The briefing template (see below). Gated server-side: premium text is replaced by placeholders (`BlurredText`), and blurred timeline rows are lorem ipsum, so real values never reach the browser. | Good foundation for the public sample: reuse its components, not its route. |
| `/pricing` | Explorer €9/mo (3 profiles/month, browse), Professional €29/mo, Enterprise (contact). FAQ. | Tier copy in the spec doesn't match (section 7, item 1). |
| `/contact` | Static page with the editors' email. | Fine as the Enterprise destination. |
| `/database` | Requires login (`proxy.ts`). Without a plan, shows nothing. | Out of scope. |

**The production briefing template** (what a Professional reader sees on a profile, in order):
header (name, sector, city, description, tags, stage, founded, signal count, last signal, est. next raise) → investor brief → "Why this matters" → signal timeline (date, type, title, description, source link) → technical profile (layers, positioning, maturity, term chips, claimed proprietary tech, differentiation) → product & market → strategy → legal entity notes → rail: founding team (with Big Tech / PhD / Repeat / Exit tags), funding (total, last round, investors, est. next raise, fundraising summary), programmes, "On file" (HQ, first seen, sector, website, LinkedIn, email, phone). Each section only appears when filled, so depth varies by company.

## 2. Proposed route and navigation

- **`/product`**: the product page, built from the current `/product` and restructured into the spec's 11 sections. `/product` redirects to it.
- **`/product/sample-briefing`**: the public sample (no account). `/sample-brief` redirects to it.
- **`/walkthrough`**: booking (already built).
- Nav: Home · **Product** · Database · Pricing. Logged-out primary button: "Free account" (already built) or "Explore a sample briefing" (decide).
- Logged-in users: hide "Create a free account" CTAs on `/product` and the sample; show "Open the database" or "Choose a plan" instead (spec section 17).

## 3. Components that can be reused

- Briefing sections from `app/startup/[slug]/page.tsx` (`MainColumn`, `TechnicalSection`, `Rail`). They are private functions inside the page file today; Next.js only allows certain exports from a page, so they must move to `components/radar/briefing/*` before both routes can use them. This is a refactor with no visual change.
- `StrengthMeter`, `ReadinessLadder`, `FirstCallSection` (built this session).
- `Monogram`, `Icon`, `StartupCardV2`, the `r2-*` dossier styles (`app/radar-v2.css`) and `lp-*` landing styles (`app/home-v2.css`).
- `AppNav`, `SiteFooter`, `AnalyticsPageTrack`, `Events` (`lib/analytics.ts`, PostHog, consent-gated).
- `walkthroughHosts()` / `bookingHref()` and the walkthrough page.
- Pricing feature lists in `app/pricing/pricing-cards.tsx` (single source for the tier overview).

## 4. Components to create

Mapped to the spec's suggested names, adapted to the codebase:

| Component | Notes |
|---|---|
| `ProductHero` | Headline, sub, CTAs; visual = a real crop of the sample briefing rendered from components (not a fake screenshot) |
| `InvestorProblemSection` | Three problem statements, no competitors named |
| `SignalToBriefingComparison` | Left: the sample company's **first** signal as it was recorded (date, type, source). Right: the briefing's real section list for that company. Labelled as an illustration. |
| `ResearchWorkflow` | 4 stages (Detect, Investigate, Brief, Act); replaces the 5-step version |
| `SampleBriefingPreview` | Excerpts + "Read the full briefing" |
| `ProductDemo` | Annotated screenshots first; video slot renders nothing until a URL is configured |
| `MethodologySection` | Reads approved source categories from a config file, not from pipelines |
| `InvestorUseCases` | 4 cards |
| `ProductTierOverview` | Reuses pricing-cards feature lists; no hardcoded new prices |
| `ProductFAQ` | `<details>` (keyboard accessible), same pattern as pricing FAQ |
| `WalkthroughBookingCTA` | Reusable button/box over `bookingHref()`, fires `walkthrough_clicked` |
| `FinalConversionSection` | |
| `lib/product-content.ts` | All approved copy, source categories, video URL, event names, in one reviewable file |

## 5. Secure approach to the public sample briefing

**Recommendation: an editorial snapshot.** An admin clicks "Publish as public sample" on a profile. The server copies the **approved fields only** into one row of a new table `public_sample_briefings` (JSON content, `snapshot_at`, `published_by`, `revoked_at`). `/product/sample-briefing` reads that row and nothing else.

Why a snapshot rather than a live flag (what the branch does now):
- The public page can never show more than was approved, even if the live profile later gains notes or contact details.
- It carries a visible snapshot date, as the spec asks.
- Revoking or replacing it is one admin action; the profile route's gating is untouched.
- Anonymous visitors never query `organizations`; the route uses the service role server-side and sends only the stored snapshot.

Fields **excluded** from the snapshot by default: email, phone, legal-entity notes (the admin form labels them "admin-only" although Professional readers see them today, which should be checked separately), est. next raise and fundraising summary (judgement calls best kept for subscribers; decide), and anything not editor-reviewed.

Facts versus interpretation: the snapshot keeps the sections apart. Signals, founders, funding and programmes are labelled **Evidence** (with source links). Investor brief, "Why this matters" and first-call preparation are labelled **Our assessment**. A short "What this briefing doesn't contain" note covers empty sections.

Indexing: `noindex` until the company and editors approve; then decide.

Cost: one migration (the table, RLS on, no policies), one admin button, one route. If approved, the live showcase flag and the signed-in unlock on `/startup/[slug]` are removed from the branch.

## 6. File-level implementation plan

**Phase 1: product page.**
`app/product/page.tsx` (new; replaces `app/product/page.tsx`, which becomes a redirect), `components/product/*.tsx` (section 4), `lib/product-content.ts`, `components/app-nav.tsx` ("Product"), `app/page.tsx` (CTAs to `/product`), metadata and Open Graph image `app/product/opengraph-image.tsx`.

**Phase 2: public briefing.**
Move briefing sections to `components/radar/briefing/*` (no visual change, verified by screenshot comparison); `supabase/migrations/…_public_sample_briefing.sql` + rollback; `lib/public-sample.ts` (build snapshot from approved fields, load snapshot); admin button on the startup edit page and `app/api/admin/startups/[id]/public-sample/route.ts`; `app/product/sample-briefing/page.tsx`; tests for the snapshot builder (excluded fields never copied) and for anonymous access.

**Phase 3: booking and conversion.**
`WalkthroughBookingCTA` on product page and sample; analytics events (section 7, item 6) in `lib/analytics.ts`; verify signup → email → landing flow and that invited trials (`trial_ends_at`, `lib/trial-emails.ts`) are unchanged.

**Phase 4: demonstration assets.** Screenshots taken with Playwright from the approved sample at 2× scale; optional video component (captions, no autoplay, lazy).

**Phase 5: QA and release.** Section 8.

## 7. Dependencies on editorial decisions and missing assets

1. **"Free Explorer account" doesn't exist.** In the app, Explorer is a **paid** plan (€9/month); there is no free tier (`lib/subscription.ts`). A free account today is "signed in, no plan". The spec's tier overview ("Explorer: Create a free account") and FAQ ("create a free Explorer account") would misdescribe pricing. Options: (a) say "free account" and "Explorer from €9/month" separately (recommended, no pricing change); (b) make Explorer free, which is a pricing and entitlement change outside this track.
2. **Headline.** Spec: "Discover earlier. Understand more. Make the right call." Earlier today: "Beyond the signal. Know who's worth the call." Pick one; the other can be the supporting line.
3. **Sample access.** Earlier today: readable after signup. Spec: no account required. This plan follows the spec. Confirm.
4. **Showcase company.** Chris and Helen choose a real, published profile that is representative, not the richest; ideally with first-call preparation filled in. Consider telling the company.
5. **Workflow steps.** Spec: 4 (Detect, Investigate, Brief, Act). Earlier today: 5 (Detect, Investigate, Brief, Outstanding questions, Track). The plan follows the spec, with "outstanding questions" inside Brief and "tracking" inside Act.
6. **Founder qualification.** The spec puts it out of scope. The branch's product page lists it as "an idea we're testing"; the walkthrough questionnaire asks investors about it. Recommend: remove from the public page, keep the questionnaire question (it collects the evidence without promising anything).
7. **Methodology categories that can be claimed today** (from the code and `docs/`):

   | Proposed category | Status in production | Claim? |
   |---|---|---|
   | Company registrations and legal records | Monitored nightly: BODACC, Pappers register data and alerts | Yes |
   | Founder and company announcements | Monitored nightly: tech press feeds, Google News | Yes |
   | Incubator and accelerator activity | Recorded by editors on profiles (programmes); not monitored automatically | "Researched", not "monitored" |
   | Public innovation funding and awards | Grants recorded by editors; i-PhD laureates read automatically but **private** (early detection Phase 1, nothing published) | "Researched"; don't claim monitoring yet |
   | Intellectual property and patents | Signal type exists, added by editors; no automated patent source | "Researched" only |
   | Research and commercialisation activity | Early detection Phase 1, private | Not yet |
   | Technical and other public signals | Technical taxonomy classified per profile by editors | Yes, as "classification" |

   Named datasets (BODACC, Pappers, i-PhD) appear only if approved. "Agentic research" should be phrased accurately: AI reads sources and drafts signals and profiles, and an editor reviews everything before publication.
8. **Booking.** Provider, the two booking URLs (`WALKTHROUGH_URL_CHRIS`, `WALKTHROUGH_URL_HELEN`), the notification address (`WALKTHROUGH_NOTIFY_EMAIL`), the 10-minute duration. Confirmed-booking tracking needs the provider's webhook (Calendly's needs a paid plan; Cal.com's is free).
9. **Enterprise contact.** The current destination is the editors' email on `/contact`. Confirm, or add a form.
10. **Assets.** Approved social image; optional video and its script approval.
11. **Copy owners.** Everything in `lib/product-content.ts` needs editor sign-off.

## 8. Testing and acceptance plan

- **Security:** an automated test that the sample snapshot builder never copies excluded fields; a request test that `/product/sample-briefing` returns only the snapshot, and that `/startup/[slug]` for a non-sample company is still gated for anonymous, free and Explorer users (compare HTML for absence of premium text).
- **Entitlements:** paid, trial, Explorer and free accounts each see exactly what they see today on a non-sample profile.
- **Signup:** email and Google signup end on the intended page; invited trials unaffected; welcome email renders.
- **Accessibility:** keyboard pass over FAQ, CTAs and booking; contrast check of the dark hero; heading order; alt text. Run axe on `/product` and the sample.
- **Responsive:** screenshots at 375, 768, 1280 px; comparison shows the signal first on mobile.
- **SEO:** title, description, canonical, Open Graph on `/product`; sample `noindex` until decided.
- **Analytics:** each event fires once with the listed properties, only after cookie consent, with no personal data.
- **Video absent:** no placeholder renders.
- **Isolation:** no file under `lib/api/`, `app/v1/`, `lib/connectors/`, `lib/detection/` or `lib/monitoring/` changes.
- Staging preview (Vercel preview of the branch) for Chris and Helen's approval before merge.

## 9. Estimated implementation sequence

1. Decisions in section 7 (editors). Items 1, 2, 3 and 4 block Phase 1–2 copy and the sample.
2. Phase 1: product page, using a placeholder for the sample until one is chosen (≈ 1 session).
3. Phase 2: component refactor, then snapshot migration, admin button and public route (≈ 1–2 sessions, plus migration approval).
4. Phase 3: booking CTA and analytics (≈ ½ session once URLs exist).
5. Phase 4: screenshots from the approved sample; video later.
6. Phase 5: QA, staging preview, approval, then merge and run migrations in production order (migration before deploy).
