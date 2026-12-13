import { strengthLevel, READINESS, type ReadinessStage } from "@/lib/signal-strength"

/** Five bars, filled to the signal's strength, with its label ("Strong"). */
export function StrengthMeter({ strength, showLabel = true }: { strength: number | null | undefined; showLabel?: boolean }) {
  const lvl = strengthLevel(strength)
  return (
    <span className="r2-str" title={`Strength ${lvl.value}/5 · ${lvl.label}: ${lvl.meaning}`} aria-label={`Signal strength ${lvl.value} of 5, ${lvl.label}`}>
      <span className="bars" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= lvl.value ? "on" : undefined} />)}
      </span>
      {showLabel && <span className="lb">{lvl.label}</span>}
    </span>
  )
}

/** Three-step path from first trace to first call, with the current step highlighted. */
export function ReadinessLadder({ stage, compact = false }: { stage?: ReadinessStage; compact?: boolean }) {
  const steps = Object.entries(READINESS) as [ReadinessStage, (typeof READINESS)[ReadinessStage]][]
  return (
    <ol className={"r2-ladder" + (compact ? " compact" : "")}>
      {steps.map(([key, s]) => (
        <li key={key} className={stage === key ? "on" : stage && READINESS[stage].step > s.step ? "done" : undefined}>
          <div className="n">0{s.step}</div>
          <div className="t">{s.label}</div>
          {!compact && <p>{s.meaning}</p>}
          {!compact && <p className="a">{s.action}</p>}
        </li>
      ))}
    </ol>
  )
}
