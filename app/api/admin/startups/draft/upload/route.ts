import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { getAdminUser } from "@/lib/admin"
import { createServiceClient } from "@/lib/supabase/server"
import { cleanUploads } from "@/lib/drafting/prompt"
import { DRAFT_BUCKET, DRAFT_MAX_BYTES, ensureDraftBucket, sweepOldUploads } from "@/lib/drafting/run"

export const runtime = "nodejs"

// Hands out a one-time upload link for a PDF the editor wants drafted.
// The browser uploads straight to private storage (so large decks don't hit
// the site's request size limit); the drafting step reads the file once,
// then deletes it.
//   POST { name, size } → { path, token }
//   DELETE { paths }     → removes uploads of a draft that did not run
export async function POST(request: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as { name?: unknown; size?: unknown }
  const size = typeof body.size === "number" ? body.size : 0
  if (size > DRAFT_MAX_BYTES) return NextResponse.json({ error: `Larger than ${DRAFT_MAX_BYTES / 1024 / 1024} MB` }, { status: 400 })
  const base = (typeof body.name === "string" ? body.name : "document.pdf")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\.pdf$/i, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "document"
  const path = `drafts/${randomUUID()}/${base}.pdf`

  const svc = await createServiceClient()
  const bucketError = await ensureDraftBucket(svc)
  if (bucketError) return NextResponse.json({ error: `Storage: ${bucketError}` }, { status: 500 })
  await sweepOldUploads(svc).catch(() => undefined)
  const { data, error } = await svc.storage.from(DRAFT_BUCKET).createSignedUploadUrl(path)
  if (error || !data) return NextResponse.json({ error: `Storage: ${error?.message ?? "no upload link"}` }, { status: 500 })
  return NextResponse.json({ path, token: data.token })
}

export async function DELETE(request: NextRequest) {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as { paths?: unknown }
  const paths = cleanUploads(body.paths)
  if (paths.length) {
    const svc = await createServiceClient()
    await svc.storage.from(DRAFT_BUCKET).remove(paths)
  }
  return NextResponse.json({ removed: paths.length })
}
