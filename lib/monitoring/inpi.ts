// INPI's national company register (RNE) API, registre-national-entreprises.inpi.fr.
// Free with an INPI account: the Radar signs in with INPI_USERNAME and
// INPI_PASSWORD and reads each startup's company record and its list of
// filed documents. Replaces the paid Pappers record reads (see run.ts).
//
// Switched off until INPI_MONITORING=on: the source needs the migration
// 20261216_inpi_monitoring.sql to be applied first.
// The password is only ever sent in the body of the sign-in request.

const API = "https://registre-national-entreprises.inpi.fr/api"

/** True when the INPI source should run: switched on and an INPI login is set. */
export function inpiConfigured(): boolean {
  return process.env.INPI_MONITORING?.trim().toLowerCase() === "on"
    && Boolean(process.env.INPI_USERNAME && process.env.INPI_PASSWORD)
}

/** Days between two reads of the same startup's INPI record; default 7. */
export function inpiIntervalDays(): number {
  const raw = process.env.INPI_INTERVAL_DAYS?.trim()
  const n = Number(raw)
  return raw && Number.isFinite(n) && n >= 0 ? n : 7
}

/** An error after which further calls this run are pointless (bad login, quota reached). */
export class InpiAccountError extends Error {}

// The sign-in token is reused for a few minutes, so one run signs in once.
let session: { token: string; until: number } | null = null
// A sign-in under way, shared by requests made at the same moment.
let signingIn: Promise<string> | null = null

/** Forgets the cached sign-in (used by tests). */
export function forgetInpiSession(): void {
  session = null
  signingIn = null
}

async function signIn(): Promise<string> {
  if (session && session.until > Date.now()) return session.token
  signingIn ??= requestToken().finally(() => { signingIn = null })
  return signingIn
}

async function requestToken(): Promise<string> {
  const res = await fetch(`${API}/sso/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username: process.env.INPI_USERNAME, password: process.env.INPI_PASSWORD }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  })
  if (res.status === 401 || res.status === 403) throw new InpiAccountError(`INPI: the login was refused (${res.status}); check INPI_USERNAME and INPI_PASSWORD`)
  if (!res.ok) throw new InpiAccountError(`INPI: sign-in failed (HTTP ${res.status})`)
  const body = (await res.json().catch(() => null)) as { token?: unknown } | null
  if (typeof body?.token !== "string") throw new InpiAccountError("INPI: sign-in reply had no token")
  session = { token: body.token, until: Date.now() + 4 * 60_000 }
  return session.token
}

async function call(path: string): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await signIn()
    const res = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    })
    // An expired token: sign in again once.
    if (res.status === 401 && attempt === 0) {
      session = null
      continue
    }
    if (res.status === 401 || res.status === 403) throw new InpiAccountError(`INPI: access refused (${res.status})`)
    if (res.status === 429) throw new InpiAccountError("INPI: daily usage limit reached (429)")
    if (res.status === 404) throw new Error("INPI: company not found (404)")
    if (!res.ok) throw new Error(`INPI: HTTP ${res.status}`)
    try {
      return await res.json()
    } catch {
      throw new Error("INPI: reply was not JSON")
    }
  }
  throw new InpiAccountError("INPI: sign-in failed twice")
}

/** The company record (identity, capital, officers, closure). */
export async function getInpiCompany(siren: string): Promise<unknown> {
  return call(`/companies/${encodeURIComponent(siren)}`)
}

/** The list of documents filed at the registry (actes; accounts are listed but skipped later). */
export async function getInpiAttachments(siren: string): Promise<unknown> {
  return call(`/companies/${encodeURIComponent(siren)}/attachments`)
}

/** Largest filed document read for drafting (bytes). */
const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024

/**
 * One filed document (acte) as PDF bytes, for profile drafting. Only documents
 * the register marks as public and not deleted are read. INPI answers either
 * with the PDF itself or with JSON holding it as a data URL.
 */
export async function downloadInpiActe(siren: string, id: string): Promise<Buffer> {
  const meta = (await call(`/actes/${encodeURIComponent(id)}`)) as Record<string, unknown> | null
  if (meta?.confidentiality !== "Public" || meta?.deleted !== false || String(meta?.siren ?? "") !== siren) {
    throw new Error("INPI: document is not public or belongs to another company")
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await signIn()
    const res = await fetch(`${API}/actes/${encodeURIComponent(id)}/download`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/pdf, application/octet-stream, application/json" },
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    })
    if (res.status === 401 && attempt === 0) {
      session = null
      continue
    }
    if (res.status === 401 || res.status === 403) throw new InpiAccountError(`INPI: access refused (${res.status})`)
    if (res.status === 429) throw new InpiAccountError("INPI: daily usage limit reached (429)")
    if (!res.ok) throw new Error(`INPI: document download failed (HTTP ${res.status})`)
    if (Number(res.headers.get("content-length")) > MAX_DOCUMENT_BYTES) throw new Error("INPI: document is too large")
    const bytes = Buffer.from(await res.arrayBuffer())
    if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error("INPI: document is too large")
    return pdfBytes(bytes)
  }
  throw new InpiAccountError("INPI: sign-in failed twice")
}

/** The PDF inside a download reply: raw bytes, or a data URL in a JSON or text body. */
export function pdfBytes(bytes: Buffer): Buffer {
  if (bytes.subarray(0, 5).toString() === "%PDF-") return bytes
  let text = bytes.toString("utf8").trim()
  try {
    const j = JSON.parse(text) as unknown
    text = typeof j === "string" ? j : typeof (j as { binaryFile?: unknown })?.binaryFile === "string" ? (j as { binaryFile: string }).binaryFile : ""
  } catch {
    // not JSON: maybe a bare data URL
  }
  const m = /^data:application\/pdf;base64,([\s\S]+)$/i.exec(text)
  const decoded = m ? Buffer.from(m[1], "base64") : null
  if (!decoded || decoded.subarray(0, 5).toString() !== "%PDF-") throw new Error("INPI: download was not a PDF")
  return decoded
}
