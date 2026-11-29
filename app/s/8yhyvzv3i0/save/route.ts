import { NextRequest } from "next/server"
import { put } from "@vercel/blob"
import { PREFIX, TEST_PREFIX } from "../store"
import { COLUMNS, COLUMN_LABEL, ROLES, type Column, type Role } from "../roles"

// Stores each save of the role board as its own private blob. Read them back
// through ../saves (key protected). Test saves (?test=1) go under their own prefix.

// One person saving needs a few dozen saves a day.
const LIMIT = { maxPerIp: 15, windowMs: 60 * 60 * 1000, maxGlobalPerDay: 60 }
const MAX_BODY = 40_000
const MAX_ITEMS = 200
const BASE = new Map<string, Role>(ROLES.map((r) => [r.id, r]))
const NEW_ID_RE = /^new-[a-z0-9]{8}$/
const ALLOWED_ORIGINS = new Set(["https://tailornate.com", "https://www.tailornate.com"])

// In-memory limiter (resets on cold start), as in /api/lead.
const ipMap = new Map<string, { count: number; resetAt: number }>()
let globalCount = { count: 0, resetAt: 0 }

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  )
}

function limited(ip: string): boolean {
  const now = Date.now()
  if (now > globalCount.resetAt) globalCount = { count: 0, resetAt: now + 24 * 60 * 60 * 1000 }
  if (globalCount.count >= LIMIT.maxGlobalPerDay) return true
  if (ipMap.size > 500) {
    for (const [k, v] of ipMap) if (now > v.resetAt) ipMap.delete(k)
  }
  const entry = ipMap.get(ip)
  if (!entry || now > entry.resetAt) {
    ipMap.set(ip, { count: 1, resetAt: now + LIMIT.windowMs })
    globalCount.count++
    return false
  }
  if (entry.count >= LIMIT.maxPerIp) return true
  entry.count++
  globalCount.count++
  return false
}

function originAllowed(origin: string | null): boolean {
  if (!origin) return true
  if (ALLOWED_ORIGINS.has(origin)) return true
  try {
    const u = new URL(origin)
    return u.protocol === "http:" && u.hostname === "localhost"
  } catch {
    return false
  }
}

// Strip control, zero-width, line-separator and bidi characters and angle brackets; collapse spaces.
const cleanTitle = (s: unknown): string =>
  typeof s === "string"
    ? s
        .replace(/[\u0000-\u001f\u007f-\u009f<>\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60)
    : ""

type Item = { id: string; title: string; column: Column; mine: boolean }

function parseItems(raw: unknown): Item[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS) return null
  const seen = new Set<string>()
  const out: Item[] = []
  for (const r of raw) {
    if (!r || typeof r !== "object") return null
    const { id, title, column, mine } = r as Record<string, unknown>
    if (typeof id !== "string" || seen.has(id)) return null
    if (!BASE.has(id) && !NEW_ID_RE.test(id)) return null
    if (typeof column !== "string" || !(COLUMNS as readonly string[]).includes(column)) return null
    const t = cleanTitle(title)
    if (t.length < 1) return null
    seen.add(id)
    out.push({ id, title: t, column: column as Column, mine: mine === true })
  }
  return out
}

type Entry = { id: string; title: string; column: Column; source: string }

// One save, as stored: the final board, the comparison with the starting list by id,
// each role's source, the time, and the same summary as readable text.
function buildRecord(items: Item[], test: boolean, now: Date) {
  const L = COLUMN_LABEL
  const finalIds = new Set(items.map((i) => i.id))
  const entry = (i: Item): Entry => ({ id: i.id, title: i.title, column: i.column, source: BASE.get(i.id)?.source ?? "added" })

  const board = Object.fromEntries(COLUMNS.map((c) => [c, items.filter((i) => i.column === c).map(entry)])) as Record<Column, Entry[]>

  const moved: { id: string; title: string; from: Column; to: Column }[] = []
  const renamed: { id: string; from: string; to: string }[] = []
  const added: Entry[] = []
  const untouchedGuesses: { id: string; title: string; column: Column }[] = []
  let unchanged = 0
  for (const i of items) {
    const b = BASE.get(i.id)
    if (!b) {
      added.push(entry(i))
      continue
    }
    const wasMoved = b.startColumn !== i.column
    const wasRenamed = b.title !== i.title
    if (wasMoved) moved.push({ id: i.id, title: i.title, from: b.startColumn, to: i.column })
    if (wasRenamed) renamed.push({ id: i.id, from: b.title, to: i.title })
    if (!wasMoved && !wasRenamed) {
      unchanged++
      if (b.guess && !i.mine) untouchedGuesses.push({ id: b.id, title: b.title, column: b.startColumn })
    }
  }
  const removed = ROLES.filter((r) => !finalIds.has(r.id)).map((r) => ({ id: r.id, title: r.title, column: r.startColumn }))

  const when = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "medium" }).format(now)

  const lines: string[] = []
  lines.push("1. הסידור הסופי", "")
  for (const c of COLUMNS) {
    lines.push(`${L[c]} (${board[c].length}):`)
    lines.push(...(board[c].length ? board[c].map((e) => `  - ${e.title}`) : ["  (ריק)"]))
    lines.push("")
  }
  const section = (title: string, list: string[]) => {
    lines.push(`${title} (${list.length}):`)
    lines.push(...(list.length ? list : ["  אין"]))
    lines.push("")
  }
  lines.push("2. השוואה לרשימה ההתחלתית", "")
  section("הועברו", moved.map((m) => `  - ${m.title}: מ״${L[m.from]}״ אל ״${L[m.to]}״`))
  section("שמם שונה", renamed.map((r) => `  - ${r.from}, שם חדש: ${r.to}`))
  section("הוסרו", removed.map((r) => `  - ${r.title} (${L[r.column]})`))
  section("נוספו", added.map((a) => `  - ${a.title}, אל ״${L[a.column]}״`))
  lines.push(`ללא שינוי: ${unchanged}`)
  section("מתוכם ניחושים שלנו שלא אושרו במפורש", untouchedGuesses.map((g) => `  - ${g.title} (${L[g.column]})`))
  lines.push("3. מקור כל תפקיד בסידור הסופי", "")
  for (const c of COLUMNS) for (const e of board[c]) lines.push(`  - ${e.title}: ${e.source}`)
  lines.push("")
  lines.push(`4. זמן השמירה: ${when} (שעון ישראל)`)

  return {
    version: 1,
    test,
    savedAt: now.toISOString(),
    savedAtIsrael: when,
    board,
    comparison: { moved, renamed, removed, added, unchanged, untouchedGuesses },
    text: lines.join("\n"),
  }
}

export async function POST(req: NextRequest) {
  if (!originAllowed(req.headers.get("origin"))) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 })
  }
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ ok: false, error: "invalid" }, { status: 415 })
  }

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) {
    return Response.json({ ok: false, error: "invalid" }, { status: 413 })
  }
  const text = await req.text().catch(() => "")
  if (text.length === 0 || text.length > MAX_BODY) {
    return Response.json({ ok: false, error: "invalid" }, { status: 400 })
  }
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return Response.json({ ok: false, error: "invalid" }, { status: 400 })
  }
  if (!body || typeof body !== "object") {
    return Response.json({ ok: false, error: "invalid" }, { status: 400 })
  }

  // Honeypot: a real person never fills this hidden field.
  if (typeof body.website === "string" && body.website.length > 0) {
    return Response.json({ ok: true })
  }

  const items = parseItems(body.items)
  if (!items) return Response.json({ ok: false, error: "invalid" }, { status: 400 })

  if (limited(clientIp(req))) {
    return Response.json({ ok: false, error: "limit" }, { status: 429 })
  }

  const test = body.test === true
  const now = new Date()
  const record = buildRecord(items, test, now)
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(16).padStart(2, "0")).join("")
  const pathname = `${test ? TEST_PREFIX : PREFIX}${now.toISOString().replace(/[:.]/g, "-")}-${rand}.json`

  try {
    await put(pathname, JSON.stringify(record, null, 2), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
    })
  } catch (e) {
    console.error("[role-sort] save failed:", e instanceof Error ? e.message : "unknown")
    return Response.json({ ok: false, error: "unavailable" }, { status: 502 })
  }

  return Response.json({ ok: true })
}
