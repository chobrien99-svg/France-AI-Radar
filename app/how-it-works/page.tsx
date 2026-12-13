import type { Metadata } from "next"
import Link from "next/link"
import { AppNav } from "@/components/app-nav"
import { SiteFooter } from "@/components/site-footer"
import { Icon } from "@/components/radar/icons"
import { StrengthMeter, ReadinessLadder } from "@/components/radar/strength-meter"
import { createServiceClient } from "@/lib/supabase/server"
import { loadShowcase } from "@/lib/showcase"
import { lines, questions } from "@/lib/first-call"
import { formatDate, signalColor, signalLabel } from "@/lib/radar"
import { POSITIONING, READINESS, STRENGTH_LEVELS, TAGLINE, readinessFor } from "@/lib/signal-strength"
import { WALKTHROUGH_LABEL, bookingHref } from "@/lib/walkthrough"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "How it works · France AI Radar",
  description: POSITIONING,
}

const WORKFLOW = [
  {
    n: "01",
    t: "Detect an early signal",
    b: "Every night the Radar checks official registers (BODACC and company filings), the tech press and news for each company it follows. A capital increase, a new director or a launch becomes a draft signal.",
    who: "Automated, then reviewed",
  },
  {
    n: "02",
    t: "Investigate the company and founders",
    b: "An editor reads the filings, the product, the patents and programmes, and each founder's track record: Big Tech, lab, previous companies and exits.",
    who: "Editors, with AI to read and draft",
  },
  {
    n: "03",
    t: "Assemble the briefing",
    b: "What the company is building, who is behind it, the evidence with sources, and why it matters to an investor. Nothing is published until an editor approves it.",
    who: "Editor-reviewed",
  },
  {
    n: "04",
    t: "Identify outstanding questions",
    b: "Each brief separates what is verified from what is not, and lists the questions worth asking on a first call.",
    who: "Editors",
  },
  {
    n: "05",
    t: "Track developments",
    b: "Monitoring continues after publication. Each new signal is scored for strength, added to the timeline, and sent to investors who set an alert.",
    who: "Automated, then reviewed",
  },
]

const LAYERS: { t: string; d: string; status: string; test?: boolean }[] = [
  { t: "Discovery", d: "Who is emerging, and which signals show activity.", status: "In every plan" },
  { t: "Intelligence briefing", d: "What the company is building, who's behind it, the supporting evidence, and why it matters.", status: "Professional" },
  { t: "First-call preparation", d: "What is already known, what remains unverified, and what an investor should ask.", status: "Professional, being added to briefs" },
  { t: "Founder qualification", d: "More information gathered by speaking to founders directly.", status: "An idea we're testing with investors", test: true },
]

type Excerpt = {
  slug: string
  name: string
  briefPara: string | null
  analystNote: string | null
  signals: { id: string; signal_date: string; signal_type: string; strength: number | null; title: string }[]
  open: string[]
  questions: { q: string; why: string | null }[]
  stage: keyof typeof READINESS
}

/** Short, real excerpts from the showcase brief. The full brief needs a free account. */
async function loadExcerpt(): Promise<Excerpt | null> {
  const svc = await createServiceClient()
  const showcase = await loadShowcase(svc)
  if (!showcase) return null
  const [{ data: profile }, { data: signals }] = await Promise.all([
    svc.from("organization_profiles").select("investor_brief, analyst_note, open_questions, first_call_questions").eq("organization_id", showcase.id).maybeSingle(),
    svc.from("signals").select("id, signal_date, signal_type, strength, title").eq("organization_id", showcase.id).order("signal_date", { ascending: false }),
  ])
  const all = (signals ?? []) as Excerpt["signals"]
  return {
    slug: showcase.slug,
    name: showcase.name,
    briefPara: profile?.investor_brief?.split(/\n\n+/)[0] ?? null,
    analystNote: profile?.analyst_note ?? null,
    signals: all.slice(0, 3),
    open: lines(profile?.open_questions).slice(0, 2),
    questions: questions(profile?.first_call_questions).slice(0, 2),
    stage: readinessFor({ signals: all, hasBrief: !!profile?.investor_brief }),
  }
}

export default async function HowItWorksPage() {
  const ex = await loadExcerpt()

  return (
    <div className="min-h-screen bg-background">
      <AppNav activePage="how" />

      {/* ---------------- Hero ---------------- */}
      <div className="r2-hero">
        <div className="page-container r2-hero-in">
          <div className="r2-eyebrow"><span className="bk" />How the Radar works</div>
          <h1 className="r2-h1">{TAGLINE}</h1>
          <p className="r2-lede">{POSITIONING}</p>
          <div className="flex flex-wrap gap-2" style={{ paddingTop: 24 }}>
            <Link href="/sample-brief" className="r2-btn p">Read a complete example brief <Icon name="arrow" size={13} /></Link>
            <Link href={bookingHref("how_it_works_hero")} className="r2-btn o" style={{ color: "#fff", borderColor: "rgba(255,255,255,.35)" }}>{WALKTHROUGH_LABEL}</Link>
          </div>
        </div>
      </div>

      <div className="page-container r2-page">
        {/* ---------------- Workflow ---------------- */}
        <section className="r2-sec">
          <div className="r2-sec-h">From first signal to first conversation</div>
          <p className="r2-prose" style={{ marginTop: -6 }}>
            <span style={{ fontSize: 16.5 }}>
              A signal tells you something happened. A brief tells you whether it matters, and what to do next. Every file on
              the Radar goes through the same five steps.
            </span>
          </p>
          <ol className="r2-steps" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))", marginTop: 24 }}>
            {WORKFLOW.map((s) => (
              <li key={s.n}>
                <div className="n">{s.n}</div>
                <h4>{s.t}</h4>
                <p>{s.b}</p>
                <p className="r2-mono-sm" style={{ marginTop: 10 }}>{s.who}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---------------- Real excerpt ---------------- */}
        <section className="r2-sec" id="example">
          <div className="r2-sec-h">What you receive: excerpts from a real brief</div>
          {ex ? (
            <>
              <p className="r2-note" style={{ marginTop: -8, marginBottom: 22 }}>
                Taken unedited from our example brief on <strong>{ex.name}</strong>, a published, editor-reviewed Radar file.
                Briefs vary in depth with what can be verified; this one is representative, not our richest.
              </p>
              {ex.briefPara && (
                <>
                  <div className="r2-lbl">Investor brief, first paragraph</div>
                  <div className="r2-prose"><p>{ex.briefPara}</p></div>
                </>
              )}
              {ex.analystNote && (
                <div className="r2-why"><div className="k">Why this matters</div><p>{ex.analystNote}</p></div>
              )}
              {ex.signals.length > 0 && (
                <div style={{ marginTop: 32 }}>
                  <div className="r2-lbl">Latest signals, scored for strength</div>
                  {ex.signals.map((g) => (
                    <div key={g.id} className="r2-tl-row">
                      <div className="dt">{formatDate(g.signal_date)}</div>
                      <div>
                        <div className="r2-cat" style={{ color: signalColor(g.signal_type) }}>{signalLabel(g.signal_type)}</div>
                        <StrengthMeter strength={g.strength} />
                      </div>
                      <div><h4>{g.title}</h4></div>
                    </div>
                  ))}
                </div>
              )}
              {(ex.open.length > 0 || ex.questions.length > 0) && (
                <div className="r2-known" style={{ marginTop: 32 }}>
                  {ex.open.length > 0 && (
                    <div><div className="r2-lbl">What remains unverified</div><ul>{ex.open.map((o, i) => <li key={i}>{o}</li>)}</ul></div>
                  )}
                  {ex.questions.length > 0 && (
                    <div><div className="r2-lbl">Questions for a first call</div><ul>{ex.questions.map((q, i) => <li key={i}>{q.q}</li>)}</ul></div>
                  )}
                </div>
              )}
              <div style={{ marginTop: 24 }}>
                <div className="r2-lbl">Where this file stands</div>
                <ReadinessLadder stage={ex.stage} compact />
              </div>
              <p style={{ marginTop: 22 }}>
                <Link href="/sample-brief" className="r2-btn p">Read the whole brief, free account <Icon name="arrow" size={13} /></Link>
              </p>
            </>
          ) : (
            <p className="r2-note">
              Our example brief is being prepared. In the meantime, <Link href={bookingHref("how_it_works_no_example")} className="r2-inline">book a walkthrough</Link> and
              we&apos;ll show you a full file live.
            </p>
          )}
        </section>

        {/* ---------------- Product layers ---------------- */}
        <section className="r2-sec">
          <div className="r2-sec-h">What the Radar delivers</div>
          <table className="r2-layers">
            <tbody>
              {LAYERS.map((l) => (
                <tr key={l.t} className={l.test ? "test" : undefined}>
                  <th>{l.t}<span className="st">{l.status}</span></th>
                  <td>{l.d}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="r2-note" style={{ marginTop: 12 }}>
            Founder qualification isn&apos;t on sale. If it would change how you work, tell us on a{" "}
            <Link href={bookingHref("how_it_works_layers")} className="r2-inline">walkthrough</Link>.
          </p>
        </section>

        {/* ---------------- Signal strength ---------------- */}
        <section className="r2-sec" id="strength">
          <div className="r2-sec-h">How strong is a signal?</div>
          <p className="r2-note" style={{ marginTop: -8, marginBottom: 12 }}>
            Every signal is scored from 1 to 5 for how much it should change an investor&apos;s view of the company. The score is
            proposed when the signal is drafted and checked by the editor who approves it.
          </p>
          <div className="r2-strength-table">
            {[...STRENGTH_LEVELS].reverse().map((l) => (
              <div key={l.value} className="row">
                <StrengthMeter strength={l.value} showLabel={false} />
                <b>{l.label}</b>
                <span>{l.meaning}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- Readiness ---------------- */}
        <section className="r2-sec" id="readiness">
          <div className="r2-sec-h">From early signal to first call</div>
          <p className="r2-note" style={{ marginTop: -8, marginBottom: 16 }}>
            Every file shows where it stands. The stage is worked out from the signals on file: how recent, how strong, and
            whether a researched brief exists.
          </p>
          <ReadinessLadder />
        </section>

        {/* ---------------- Alongside discovery platforms ---------------- */}
        <section className="r2-sec">
          <div className="r2-sec-h">Alongside the platforms you already use</div>
          <p className="r2-prose" style={{ marginTop: -6 }}>
            <span style={{ fontSize: 16.5 }}>
              Global discovery platforms are built for breadth: millions of companies, funding histories, market maps. The
              Radar covers one ecosystem in depth, at the point those platforms have little to say: before a round is
              announced, sometimes before a website exists.
            </span>
          </p>
          <div className="r2-cmp" style={{ marginTop: 20 }}>
            <div>
              <h4>Use a discovery platform to…</h4>
              <ul>
                <li>Screen across countries and sectors</li>
                <li>Check funding history and cap tables after rounds are announced</li>
                <li>Build market maps and comparable sets</li>
              </ul>
            </div>
            <div className="us">
              <h4>Use the Radar to…</h4>
              <ul>
                <li>Hear about French AI companies at incorporation or first trace</li>
                <li>Read why a company matters, with sources, before you reach out</li>
                <li>Know what is unverified and what to ask on the first call</li>
                <li>Follow a company with alerts until the timing is right</li>
              </ul>
            </div>
          </div>
          <p className="r2-note" style={{ marginTop: 12 }}>
            Many readers use both: a platform to see the market, the Radar to decide whom to call and to prepare for the call.
          </p>
        </section>

        {/* ---------------- CTA ---------------- */}
        <div className="r2-upsell">
          <h5>See it on a real file</h5>
          <p>Create a free account to read our example brief in full, or let an editor walk you through it in ten minutes.</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link href="/sample-brief" className="r2-btn p">Read the example brief</Link>
            <Link href={bookingHref("how_it_works_footer")} className="r2-btn o">{WALKTHROUGH_LABEL}</Link>
            <Link href="/pricing" className="r2-btn o">See plans</Link>
          </div>
        </div>
      </div>
      <SiteFooter />
    </div>
  )
}
