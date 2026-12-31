import { FollowButton } from "@/components/founder-watch/follow-button"
import type { FounderWatchCard as Card } from "@/lib/detection/founder-watch"

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : null

/**
 * One Founders to watch card, exactly as subscribers see it. Also used as the
 * editor's preview in Admin › Candidates, so what Chris checks is what ships.
 */
export function FounderWatchCard({ card, canFollow = false, preview = false }: { card: Card; canFollow?: boolean; preview?: boolean }) {
  return (
    <article className="data-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold text-foreground">{card.name}</h3>
          <p className="mt-0.5 text-[13px] text-foreground">{card.headline}{card.lab ? <span className="text-muted-foreground"> · {card.lab}</span> : null}</p>
        </div>
        {canFollow && !preview ? <FollowButton candidateId={card.id} following={card.following} /> : null}
        {preview ? <span className="border border-border px-2 py-1 text-[11px] text-muted-foreground">Follow button</span> : null}
      </div>
      <p className="mt-3 text-[13px]">
        <span className="text-muted-foreground">Stage: </span>
        <span className="bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">{card.stageLabel}</span>
        {card.stageSince ? <span className="text-muted-foreground"> (confirmed by Radar editors, {fmt(card.stageSince)})</span> : null}
      </p>
      {card.evidence.length > 0 && (
        <p className="mt-2 text-[12px] text-foreground">
          <span className="text-muted-foreground">Evidence: </span>
          {card.evidence.map((e, i) => (
            <span key={i}>
              {i > 0 ? " · " : ""}
              {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer" className="underline">{e.label}</a> : e.label}
            </span>
          ))}
        </p>
      )}
      <p className="mt-2 text-[12px] text-foreground"><span className="text-muted-foreground">People: </span>{card.people}</p>
      {card.history.length > 1 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Trail: {card.history.map((h) => `${h.label} ${fmt(h.at)}`).join(" → ")}
        </p>
      )}
    </article>
  )
}
