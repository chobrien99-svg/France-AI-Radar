import { BlurredText } from "@/components/blurred-gate"
import { lines, questions } from "@/lib/first-call"

/**
 * "First-call preparation": what is verified, what is not, and what to ask.
 * Renders nothing when an editor hasn't filled any of the three fields.
 */
export function FirstCallSection({
  knownFacts,
  openQuestions,
  firstCallQuestions,
  blur = false,
}: {
  knownFacts: string | null | undefined
  openQuestions: string | null | undefined
  firstCallQuestions: string | null | undefined
  blur?: boolean
}) {
  const known = lines(knownFacts)
  const open = lines(openQuestions)
  const qs = questions(firstCallQuestions)
  if (!known.length && !open.length && !qs.length) return null

  return (
    <section className="r2-sec">
      <div className="r2-sec-h">First-call preparation</div>
      {(known.length > 0 || open.length > 0) && (
        <div className="r2-known">
          <div>
            <div className="r2-lbl">What we know</div>
            {known.length ? (
              <ul>{known.map((k, i) => <li key={i}><BlurredText blur={blur}>{k}</BlurredText></li>)}</ul>
            ) : (
              <p className="r2-mono-sm" style={{ marginTop: 8 }}>Nothing verified beyond the signals above.</p>
            )}
          </div>
          <div>
            <div className="r2-lbl">What remains unverified</div>
            {open.length ? (
              <ul>{open.map((k, i) => <li key={i}><BlurredText blur={blur}>{k}</BlurredText></li>)}</ul>
            ) : (
              <p className="r2-mono-sm" style={{ marginTop: 8 }}>No open questions on file.</p>
            )}
          </div>
        </div>
      )}
      {qs.length > 0 && (
        <div style={{ marginTop: 22 }}>
          <div className="r2-lbl">Questions for a first call</div>
          <ol className="r2-qa">
            {qs.map((x, i) => (
              <li key={i}>
                <div>
                  <div className="q"><BlurredText blur={blur}>{x.q}</BlurredText></div>
                  {x.why && <div className="w"><BlurredText blur={blur}>{x.why}</BlurredText></div>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}
