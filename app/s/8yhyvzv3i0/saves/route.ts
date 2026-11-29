import { createHash, timingSafeEqual } from "node:crypto"
import { NextRequest } from "next/server"
import { del, get, list } from "@vercel/blob"
import { PREFIX, TEST_PREFIX } from "../store"

// Owner-only access to the stored board saves.
//   GET    returns every board, most recently saved first.
//   DELETE removes test saves only (those under the test prefix).
// Authorization: Bearer <key>. Only the key's SHA-256 is here; the key itself
// lives outside the repository (the same pattern as proxy.ts).
const KEY_SHA256 = "5620312f8c0587e99aefb76084ae9047e4974482e652fe1634d5118604240ed8"

function authorized(req: NextRequest): boolean {
  const header = req.headers.get("authorization") ?? ""
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : ""
  if (!key) return false
  const given = createHash("sha256").update(key).digest()
  return timingSafeEqual(given, Buffer.from(KEY_SHA256, "hex"))
}

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } })

async function allBlobs(prefix: string) {
  const blobs: { pathname: string; uploadedAt: Date }[] = []
  let cursor: string | undefined
  do {
    const page = await list({ prefix, cursor })
    blobs.push(...page.blobs)
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)
  return blobs
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return notFound()
  try {
    const blobs = await allBlobs(PREFIX)
    const saves = await Promise.all(
      blobs.map(async (b) => {
        const res = await get(b.pathname, { access: "private", useCache: false })
        let record: unknown = null
        try {
          record = res?.stream ? JSON.parse(await new Response(res.stream).text()) : null
        } catch {
          // A damaged blob shows as null instead of hiding every other save.
        }
        return { pathname: b.pathname, test: b.pathname.startsWith(TEST_PREFIX), uploadedAt: b.uploadedAt, record }
      }),
    )
    // Newest first by the board's last save; a record without one falls back to the upload time.
    const last = (s: (typeof saves)[number]) => {
      const t = (s.record as { lastSavedAt?: unknown } | null)?.lastSavedAt
      const ms = typeof t === "string" ? Date.parse(t) : NaN
      return Number.isNaN(ms) ? new Date(s.uploadedAt).getTime() : ms
    }
    saves.sort((a, b) => last(b) - last(a))
    return Response.json({ count: saves.length, saves }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    console.error("[role-sort] read failed:", e instanceof Error ? e.message : "unknown")
    return Response.json({ error: "unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } })
  }
}

export async function DELETE(req: NextRequest) {
  if (!authorized(req)) return notFound()
  try {
    const paths = (await allBlobs(TEST_PREFIX)).map((b) => b.pathname)
    if (paths.length) await del(paths)
    return Response.json({ deleted: paths.length }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    console.error("[role-sort] delete failed:", e instanceof Error ? e.message : "unknown")
    return Response.json({ error: "unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } })
  }
}
