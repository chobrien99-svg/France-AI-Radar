// First-call preparation fields are stored as plain text, one item per line.
// A question may carry its reason after " | ".

/** Non-empty lines, with any leading bullet ("-", "•", "*", "1.") removed. */
export function lines(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
}

export type FirstCallQuestion = { q: string; why: string | null }

export function questions(text: string | null | undefined): FirstCallQuestion[] {
  return lines(text).map((l) => {
    const i = l.indexOf(" | ")
    return i === -1 ? { q: l, why: null } : { q: l.slice(0, i).trim(), why: l.slice(i + 3).trim() || null }
  })
}
