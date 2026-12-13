// When the nightly Early Detection job reads each source.

export type ScheduledSource = { slug: string; last_success_at: string | null; history_complete: boolean | null }

/**
 * When a source is next due, or null if it is due now. A source is due every
 * night until its history import is complete; after that, every
 * `everyDays` days from its last successful read (less an hour, so a nightly
 * job that starts a few minutes early doesn't push the check back a day).
 */
export function nextCheck(src: ScheduledSource, everyDays: number): Date | null {
  if (!src.last_success_at || !src.history_complete || everyDays <= 1) return null
  return new Date(new Date(src.last_success_at).getTime() + everyDays * 86_400_000 - 3_600_000)
}
