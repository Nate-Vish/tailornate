import { NextRequest } from "next/server"
import { BlobNotFoundError, BlobPreconditionFailedError, get, head, put } from "@vercel/blob"
import { PREFIX, TEST_PREFIX } from "../store"
import { COLUMNS, COLUMN_LABEL, ROLES, type Column, type Role } from "../roles"
import { TREE, type TreeNode } from "../hierarchy"
import { appendLog, diffBoard, diffTree, logText, readLog, seenIds, type Log } from "./history"

// Autosave for the role board: one private blob per browser (its random board id),
// overwritten on every save. Read them back through ../saves (key protected).
// Test saves (?test=1) go under their own prefix. The hierarchy tree under the board saves
// here too (kind "tree"), to its own blob beside the board's.

// The page saves about 2 seconds after the last change, so one person working
// steadily sends well under 100 saves an hour. The caps sit far above that and
// still stop a script.
const LIMIT = { maxPerIp: 300, windowMs: 60 * 60 * 1000, maxGlobalPerDay: 1500 }
const MAX_BODY = 40_000
const MAX_ITEMS = 200
const BASE = new Map<string, Role>(ROLES.map((r) => [r.id, r]))
const TREE_BASE = new Map<string, TreeNode>(TREE.map((n) => [n.id, n]))
const NEW_ID_RE = /^new-[a-z0-9]{8}$/
const BOARD_ID_RE = /^[a-z0-9]{20}$/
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

type Item = { id: string; title: string; column: Column; mine: boolean; ok?: boolean }

function parseItems(raw: unknown): Item[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS) return null
  const seen = new Set<string>()
  const out: Item[] = []
  for (const r of raw) {
    if (!r || typeof r !== "object") return null
    const { id, title, column, mine, ok } = r as Record<string, unknown>
    if (typeof id !== "string" || seen.has(id)) return null
    if (!BASE.has(id) && !NEW_ID_RE.test(id)) return null
    if (typeof column !== "string" || !(COLUMNS as readonly string[]).includes(column)) return null
    const t = cleanTitle(title)
    if (t.length < 1) return null
    seen.add(id)
    out.push({ id, title: t, column: column as Column, mine: mine === true, ...(ok === true ? { ok: true } : {}) })
  }
  return out
}

type Node = { id: string; title: string; parent: string | null }

// A tree is valid when every id is known or new, every parent is one of its nodes, and
// no node sits under itself.
function parseTree(raw: unknown): Node[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS) return null
  const out: Node[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    if (!r || typeof r !== "object") return null
    const { id, title, parent } = r as Record<string, unknown>
    if (typeof id !== "string" || seen.has(id)) return null
    if (!TREE_BASE.has(id) && !NEW_ID_RE.test(id)) return null
    if (parent !== null && typeof parent !== "string") return null
    const t = cleanTitle(title)
    if (t.length < 1) return null
    seen.add(id)
    out.push({ id, title: t, parent: parent as string | null })
  }
  const byId = new Map(out.map((n) => [n.id, n]))
  for (const n of out) {
    if (n.parent !== null && !byId.has(n.parent)) return null
    const path = new Set<string>([n.id])
    for (let p = n.parent; p; p = byId.get(p)?.parent ?? null) {
      if (path.has(p)) return null
      path.add(p)
    }
  }
  return out
}

// One tree, as stored: the nodes, what changed from the starting tree, and the tree as
// readable indented text.
function buildTreeRecord(nodes: Node[], test: boolean, treeId: string, rev: number, first: Date, now: Date, log: Log) {
  const title = (id: string | null, list: { id: string; title: string }[]) => (id ? (list.find((n) => n.id === id)?.title ?? "") : "")
  const top = "ראש העץ"
  const finalIds = new Set(nodes.map((n) => n.id))
  const moved: { id: string; title: string; from: string; to: string }[] = []
  const renamed: { id: string; from: string; to: string }[] = []
  const added: { id: string; title: string; under: string }[] = []
  for (const n of nodes) {
    const b = TREE_BASE.get(n.id)
    if (!b) {
      added.push({ id: n.id, title: n.title, under: title(n.parent, nodes) || top })
      continue
    }
    if (b.parent !== n.parent) moved.push({ id: n.id, title: n.title, from: title(b.parent, TREE) || top, to: title(n.parent, nodes) || top })
    if (b.title !== n.title) renamed.push({ id: n.id, from: b.title, to: n.title })
  }
  const removed = TREE.filter((n) => !finalIds.has(n.id)).map((n) => ({ id: n.id, title: n.title }))

  const israel = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "medium" })
  const lines: string[] = ["1. העץ", ""]
  const walk = (p: string | null, depth: number) => {
    for (const n of nodes.filter((x) => x.parent === p)) {
      lines.push(`${"  ".repeat(depth + 1)}- ${n.title}`)
      walk(n.id, depth + 1)
    }
  }
  walk(null, 0)
  lines.push("")
  const section = (head: string, list: string[]) => {
    lines.push(`${head} (${list.length}):`)
    lines.push(...(list.length ? list : ["  אין"]))
    lines.push("")
  }
  lines.push("2. השוואה לעץ ההתחלתי", "")
  section("הועברו", moved.map((m) => `  - ${m.title}: מתחת ל״${m.from}״ אל מתחת ל״${m.to}״`))
  section("שמם שונה", renamed.map((r) => `  - ${r.from}, שם חדש: ${r.to}`))
  section("הוסרו", removed.map((r) => `  - ${r.title}`))
  section("נוספו", added.map((a) => `  - ${a.title}, מתחת ל״${a.under}״`))
  lines.push("3. זמני שמירה (שעון ישראל)", "")
  lines.push(`  - נשמר לראשונה: ${israel.format(first)}`)
  lines.push(`  - עודכן לאחרונה: ${israel.format(now)}`)
  lines.push("", "4. כל השינויים, לפי תפקיד", "")
  const place = (n: { title: string; parent: string | null } | undefined, list: { id: string; title: string }[]) =>
    n ? `מתחת ל״${title(n.parent, list) || top}״, בשם ״${n.title}״` : ""
  lines.push(
    ...logText(
      log,
      "tree",
      (id) => place(TREE_BASE.get(id), TREE) || "לא היה בעץ",
      (id) => place(nodes.find((n) => n.id === id), nodes) || "הוסר",
    ),
  )

  return {
    version: 2,
    kind: "tree",
    test,
    boardId: treeId,
    rev,
    firstSavedAt: first.toISOString(),
    lastSavedAt: now.toISOString(),
    lastSavedAtIsrael: israel.format(now),
    nodes,
    comparison: { moved, renamed, removed, added },
    log,
    text: lines.join("\n"),
  }
}

type Entry = { id: string; title: string; column: Column; source: string }

// One board, as stored: the board, the comparison with the starting list by id,
// each role's source, when it was first and last saved, and the same summary as readable text.
function buildRecord(items: Item[], test: boolean, boardId: string, rev: number, first: Date, now: Date, log: Log) {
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
  const confirmed = items.filter((i) => i.ok).map((i) => ({ id: i.id, title: i.title }))

  const israel = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "medium" })
  const when = israel.format(now)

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
  section("אושר שהתפקיד קיים", confirmed.map((c) => `  - ${c.title}`))
  lines.push(`ללא שינוי: ${unchanged}`)
  section("מתוכם ניחושים שלנו שלא אושרו במפורש", untouchedGuesses.map((g) => `  - ${g.title} (${L[g.column]})`))
  lines.push("3. מקור כל תפקיד בסידור הסופי", "")
  for (const c of COLUMNS) for (const e of board[c]) lines.push(`  - ${e.title}: ${e.source}`)
  lines.push("")
  lines.push("4. זמני שמירה (שעון ישראל)", "")
  lines.push(`  - נשמר לראשונה: ${israel.format(first)}`)
  lines.push(`  - עודכן לאחרונה: ${when}`)
  lines.push("", "5. כל השינויים, לפי תפקיד", "")
  const where = (column: Column, title: string) => `${L[column]}, בשם ״${title}״`
  lines.push(
    ...logText(
      log,
      "board",
      (id) => {
        const b = BASE.get(id)
        return b ? where(b.startColumn, b.title) : "לא היה ברשימה"
      },
      (id) => {
        const i = items.find((x) => x.id === id)
        return i ? where(i.column, i.title) : "הוסר"
      },
    ),
  )

  return {
    version: 3,
    test,
    boardId,
    rev,
    firstSavedAt: first.toISOString(),
    lastSavedAt: now.toISOString(),
    lastSavedAtIsrael: when,
    board,
    // The board as sent, with the placed and confirmed marks, for the next save to compare with.
    state: items,
    comparison: { moved, renamed, removed, added, unchanged, untouchedGuesses, confirmed },
    log,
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

  const isTree = body.kind === "tree"
  const items = isTree ? null : parseItems(body.items)
  const nodes = isTree ? parseTree(body.nodes) : null
  const boardId = typeof body.boardId === "string" && BOARD_ID_RE.test(body.boardId) ? body.boardId : null
  const rev = Number.isSafeInteger(body.rev) && (body.rev as number) > 0 ? (body.rev as number) : null
  if (!(items || nodes) || !boardId || !rev) return Response.json({ ok: false, error: "invalid" }, { status: 400 })

  if (limited(clientIp(req))) {
    return Response.json({ ok: false, error: "limit" }, { status: 429 })
  }

  const test = body.test === true
  const pathname = `${test ? TEST_PREFIX : PREFIX}${isTree ? "tree-" : ""}${boardId}.json`

  // Read the current record for its first save time and revision, then write only if
  // this save is newer, and only if nobody wrote in between (ETag check). A save that
  // lost the race reads again; one older than what is stored is dropped.
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await readCurrent(pathname)
      if (current && current.rev >= rev) return Response.json({ ok: true })
      const now = new Date()
      const log = nextLog(current?.record ?? null, nodes, items, now)
      const record = nodes
        ? buildTreeRecord(nodes, test, boardId, rev, current?.first ?? now, now, log)
        : buildRecord(items!, test, boardId, rev, current?.first ?? now, now, log)
      try {
        await put(pathname, JSON.stringify(record), {
          access: "private",
          contentType: "application/json",
          addRandomSuffix: false,
          ...(current ? { ifMatch: current.etag } : { allowOverwrite: false }),
        })
        return Response.json({ ok: true })
      } catch (e) {
        if (attempt < 2 && (e instanceof BlobPreconditionFailedError || (!current && isAlreadyExists(e)))) continue
        throw e
      }
    }
    throw new Error("write conflict")
  } catch (e) {
    console.error("[role-sort] save failed:", e instanceof Error ? e.message : "unknown")
    return Response.json({ ok: false, error: "unavailable" }, { status: 502 })
  }
}

// What changed since the last save, appended to its log. With no save before, the
// comparison is with the starting list or tree, so the log covers everything from the start.
// A save that exists but could not be parsed starts a new log, marked as not from the start.
function nextLog(prev: Record<string, unknown> | "damaged" | null, nodes: Node[] | null, items: Item[] | null, now: Date): Log {
  if (prev === "damaged") return appendLog(null, [], now, false)
  const prevLog = readLog(prev?.log)
  const fromStart = prevLog ? prevLog.fromStart : !prev
  if (nodes) {
    const before = prev ? storedNodes(prev.nodes) : TREE.map(({ id, title, parent }) => ({ id, title, parent }))
    if (!before) return appendLog(prevLog, [], now, fromStart)
    return appendLog(prevLog, diffTree(before, nodes, "ראש העץ", seenIds(prevLog, TREE_BASE.keys())), now, fromStart)
  }
  const seed = ROLES.map((r) => ({ id: r.id, title: r.title, column: r.startColumn as string, mine: !r.guess, ok: false }))
  const kept = prev ? storedItems(prev.state) : seed
  // The old board field has no placed or confirmed marks, so those are not compared against it.
  const exact = kept !== null
  const before = kept ?? (prev ? storedBoard(prev.board) : null)
  if (!before) return appendLog(prevLog, [], now, fromStart)
  const changes = diffBoard(before, items!, (c) => COLUMN_LABEL[c as Column] ?? c, seenIds(prevLog, BASE.keys()), exact)
  return appendLog(prevLog, changes, now, fromStart)
}

// The state kept in an earlier save, read defensively: a field that does not look right
// means no comparison for this save rather than a wrong one.
const isStr = (v: unknown): v is string => typeof v === "string"
function storedItems(raw: unknown) {
  if (!Array.isArray(raw)) return null
  const out = raw.filter((r) => r && isStr(r.id) && isStr(r.title) && isStr(r.column))
  return out.length === raw.length ? out.map((r) => ({ id: r.id, title: r.title, column: r.column, mine: r.mine === true, ok: r.ok === true })) : null
}
function storedBoard(raw: unknown) {
  if (!raw || typeof raw !== "object") return null
  return storedItems(Object.values(raw as Record<string, unknown>).flatMap((v) => (Array.isArray(v) ? v : [null])))
}
function storedNodes(raw: unknown) {
  if (!Array.isArray(raw)) return null
  const ok = raw.every((r) => r && isStr(r.id) && isStr(r.title) && (r.parent === null || isStr(r.parent)))
  return ok ? raw.map((r) => ({ id: r.id as string, title: r.title as string, parent: r.parent as string | null })) : null
}

const isAlreadyExists = (e: unknown) => e instanceof Error && /already exists/i.test(e.message)

// The ETag comes from head(), the same API that checks ifMatch; the one get() returns is
// the delivery header and does not match. If the blob changes between the two reads,
// the write fails its ETag check and the loop reads again.
async function readCurrent(
  pathname: string,
): Promise<{ etag: string; rev: number; first: Date | null; record: Record<string, unknown> | "damaged" } | null> {
  let etag: string
  try {
    etag = (await head(pathname)).etag
  } catch (e) {
    if (e instanceof BlobNotFoundError) return null
    throw e
  }
  const res = await get(pathname, { access: "private", useCache: false })
  // A failed read must not pass for an empty save: that would overwrite its log. The client retries.
  if (!res || res.statusCode !== 200) throw new Error("read failed")
  const body = await new Response(res.stream).text()
  let rev = 0
  let first: Date | null = null
  let record: Record<string, unknown> | "damaged" = "damaged"
  try {
    const r = JSON.parse(body) as { rev?: unknown; firstSavedAt?: unknown }
    if (r && typeof r === "object") record = r as Record<string, unknown>
    if (Number.isSafeInteger(r.rev)) rev = r.rev as number
    const d = typeof r.firstSavedAt === "string" ? new Date(r.firstSavedAt) : null
    if (d && !Number.isNaN(d.getTime())) first = d
  } catch {
    // A damaged record is overwritten by the next good save.
  }
  return { etag, rev, first, record }
}
