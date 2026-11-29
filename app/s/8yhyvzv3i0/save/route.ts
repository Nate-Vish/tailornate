import { NextRequest } from "next/server"
import { COLUMNS, COLUMN_LABEL, ROLES, type Column, type Role } from "../roles"

// Saves the role board by email (Resend), the same way /api/lead sends.
// No storage: the email is the record.

// One person saving needs a few dozen sends a day; the Resend key is shared with /api/lead.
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

function buildEmail(items: Item[]): string {
  const L = COLUMN_LABEL
  const lines: string[] = []
  const finalIds = new Set(items.map((i) => i.id))

  lines.push("1. הסידור הסופי", "")
  for (const c of COLUMNS) {
    const inCol = items.filter((i) => i.column === c)
    lines.push(`${L[c]} (${inCol.length}):`)
    for (const i of inCol) lines.push(`  - ${i.title}`)
    if (inCol.length === 0) lines.push("  (ריק)")
    lines.push("")
  }

  const moved: string[] = []
  const renamed: string[] = []
  const added: string[] = []
  const untouchedGuesses: string[] = []
  let unchanged = 0
  for (const i of items) {
    const b = BASE.get(i.id)
    if (!b) {
      added.push(`  - ${i.title}, אל ״${L[i.column]}״`)
      continue
    }
    const wasMoved = b.startColumn !== i.column
    const wasRenamed = b.title !== i.title
    if (wasMoved) moved.push(`  - ${i.title}: מ״${L[b.startColumn]}״ אל ״${L[i.column]}״`)
    if (wasRenamed) renamed.push(`  - ${b.title}, שם חדש: ${i.title}`)
    if (!wasMoved && !wasRenamed) {
      unchanged++
      if (b.guess && !i.mine) untouchedGuesses.push(`  - ${b.title} (${L[b.startColumn]})`)
    }
  }
  const removed = ROLES.filter((r) => !finalIds.has(r.id)).map((r) => `  - ${r.title} (${L[r.startColumn]})`)

  const section = (title: string, list: string[]) => {
    lines.push(`${title} (${list.length}):`)
    lines.push(...(list.length ? list : ["  אין"]))
    lines.push("")
  }
  lines.push("2. השוואה למה ששלחנו", "")
  section("הועברו", moved)
  section("שמם שונה", renamed)
  section("הוסרו", removed)
  section("נוספו", added)
  lines.push(`ללא שינוי: ${unchanged}`)
  lines.push(`מתוכם ניחושים שלנו שלא אושרו במפורש (${untouchedGuesses.length}):`)
  lines.push(...(untouchedGuesses.length ? untouchedGuesses : ["  אין"]))
  lines.push("")

  lines.push("3. מקור כל תפקיד בסידור הסופי", "")
  for (const i of items) lines.push(`  - ${i.title}: ${BASE.get(i.id)?.source ?? "added"}`)
  lines.push("")

  const when = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date())
  lines.push(`4. זמן השמירה: ${when} (שעון ישראל)`)

  return lines.join("\n")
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

  // All three must be set; no fallbacks, so a send proves the configuration.
  // Unset names are logged, never values.
  const apiKey = process.env.RESEND_API_KEY
  const to = process.env.LEAD_TO_EMAIL
  const from = process.env.LEAD_FROM_EMAIL
  if (!apiKey || !to || !from) {
    const unset = ["RESEND_API_KEY", "LEAD_TO_EMAIL", "LEAD_FROM_EMAIL"].filter((k) => !process.env[k])
    console.error("[role-sort] board not delivered; unset:", unset.join(", "))
    return Response.json({ ok: false, error: "unavailable" }, { status: 503 })
  }

  const isTest = body.test === true
  const subject = `${isTest ? "[בדיקה] " : ""}[סידור תפקידים] סידור חדש`

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text: buildEmail(items) }),
  })

  if (!res.ok) {
    console.error("[role-sort] send failed:", res.status, await res.text().catch(() => ""))
    return Response.json({ ok: false, error: "unavailable" }, { status: 502 })
  }

  const sent = (await res.json().catch(() => null)) as { id?: string } | null
  // The Resend id is returned only for test saves, so the check can be proven.
  return Response.json(isTest ? { ok: true, id: sent?.id ?? null } : { ok: true })
}
