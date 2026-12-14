"use client"

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import type { Column } from "./roles"
import { UndoIcon } from "./icons"

export type StartRole = { id: string; title: string; startColumn: Column; guess: boolean; issue?: string }
type ColumnDef = { id: Column; label: string }
// ok: they answered that the role exists, which settles its open question.
type Item = { id: string; title: string; column: Column; mine: boolean; ok?: boolean }
type Snap = { items: Item[]; removed: Item[] }
type Stored = {
  v: 1
  items: Item[]
  removed: Item[]
  seenIntro: boolean
  boardId?: string | null
  savedHash?: string | null
  savedAt?: number | null
}

const HINT: Record<Column, string> = {
  minimum: "בלי מגע עם מטופלים",
  basic: "מגע עם מטופלים",
  extended: "חשיפה לדם",
}

// Bump only when the stored format changes, or when the role list is replaced as a whole.
// Roles added to the list are merged into a stored board on load (see the load effect), and
// roles she removed stay removed. v4 and v5, 2026-12-14: the list became the workbook's own role
// names, and a stored board keeps its old titles, so every browser starts from the new list.
const STORAGE_KEY = "rs-board-v5"
const MAX_TITLE = 60
const NEW_ID_RE = /^new-[a-z0-9]{8}$/
const BOARD_ID_RE = /^[a-z0-9]{20}$/
// Autosave waits this long after the last change; a failed save retries with a growing wait.
const QUIET_MS = 2000
const RETRY_MAX_MS = 60_000

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length ? hits : rectIntersection(args)
}

function randomId(length: number): string {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789"
  const buf = new Uint8Array(length)
  crypto.getRandomValues(buf)
  return Array.from(buf, (b) => abc[b % abc.length]).join("")
}
const newId = () => "new-" + randomId(8)

// Solid boxes (hers or confirmed) above dashed ones (our guesses), each group in its own order.
const solidFirst = (list: Item[]) => [...list.filter((i) => i.mine), ...list.filter((i) => !i.mine)]

// A word this long does not fit a phone column at the normal size; such boxes get smaller text there.
const longWord = (title: string) => title.split(/\s+/).some((w) => w.length > 10)

// Strips what the server strips (control, zero-width, bidi characters and angle brackets),
// so a title the board accepts is never one the server rejects.
const tidy = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f-\u009f<>\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TITLE)

function readStored(): Stored | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Stored
    return s && s.v === 1 && Array.isArray(s.items) && Array.isArray(s.removed) ? s : null
  } catch {
    return null
  }
}

function writeStored(s: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    // Private mode or blocked storage: the board still works for this visit.
  }
}

export default function Board({ roles, columns }: { roles: StartRole[]; columns: ColumnDef[] }) {
  const initial = useMemo<Item[]>(
    () => roles.map((r) => ({ id: r.id, title: r.title, column: r.startColumn, mine: !r.guess })),
    [roles],
  )
  const guessIds = useMemo(() => new Set(roles.filter((r) => r.guess).map((r) => r.id)), [roles])
  // Roles with an open question; they keep it when moved or renamed.
  const issues = useMemo(() => new Set(roles.filter((r) => r.issue).map((r) => r.id)), [roles])
  // The question is settled once both are answered: the role exists, and its plan is theirs.
  const flagged = useCallback((i: Item) => issues.has(i.id) && !(i.ok && i.mine), [issues])

  const [items, setItems] = useState<Item[]>(initial)
  const issueCount = useMemo(() => items.filter(flagged).length, [items, flagged])
  const [removed, setRemoved] = useState<Item[]>([])
  const [seenIntro, setSeenIntro] = useState(true)
  const [boardId, setBoardId] = useState<string | null>(null)
  const [savedHash, setSavedHash] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [ready, setReady] = useState(false)

  const [openId, setOpenId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [landed, setLanded] = useState<{ id: string; n: number } | null>(null)
  const [toast, setToast] = useState<{ text: string; undoable?: boolean } | null>(null)
  // Every change can be taken back, newest first, until the page is reloaded.
  const [past, setPast] = useState<Snap[]>([])
  // On a phone one plan shows at a time, chosen from a row of tabs.
  const [narrow, setNarrow] = useState(false)
  const [tab, setTab] = useState<Column>(columns[0].id)
  const [introStep, setIntroStep] = useState(0)
  const [saving, setSaving] = useState<"idle" | "sending" | "retry" | "rejected">("idle")
  const honeypot = useRef<HTMLInputElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load what was saved in this browser, once, after the first render.
  useEffect(() => {
    const s = readStored()
    /* eslint-disable react-hooks/set-state-in-effect -- browser storage is only readable after mount */
    if (s) {
      // Keep the saved board in step with the role list: drop ids that no longer
      // exist, and add roles that were added to the list since this board was saved.
      const known = new Set(initial.map((i) => i.id))
      const cols = new Set<string>(columns.map((c) => c.id))
      const valid = (i: Item) => (known.has(i.id) || NEW_ID_RE.test(i.id)) && cols.has(i.column)
      // Clean stored titles too, so one kept from an older version cannot block every save.
      const clean = (list: Item[]) =>
        list
          .map((i) => ({ ...i, title: typeof i.title === "string" ? tidy(i.title) : "" }))
          .filter((i) => i.title && valid(i))
      const kept = clean(s.items)
      const keptRemoved = clean(s.removed)
      const seen = new Set([...kept, ...keptRemoved].map((i) => i.id))
      setItems([...kept, ...initial.filter((i) => !seen.has(i.id))])
      setRemoved(keptRemoved)
      setSeenIntro(s.seenIntro)
      setBoardId(typeof s.boardId === "string" && BOARD_ID_RE.test(s.boardId) ? s.boardId : randomId(20))
      setSavedHash(typeof s.savedHash === "string" ? s.savedHash : null)
      setSavedAt(typeof s.savedAt === "number" ? s.savedAt : null)
    } else {
      setSeenIntro(false)
      // Made here, not at the first save, so it is in browser storage before any save can go out.
      setBoardId(randomId(20))
    }
    setReady(true)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initial, columns])

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 600px)")
    const on = () => setNarrow(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])

  useEffect(() => {
    if (ready) writeStored({ v: 1, items, removed, seenIntro, boardId, savedHash, savedAt })
  }, [ready, items, removed, seenIntro, boardId, savedHash, savedAt])

  const hash = useMemo(() => JSON.stringify(items), [items])
  const initialHash = useMemo(() => JSON.stringify(initial), [initial])
  // Unsaved when the board differs from the last save, or, before any save, from the
  // starting list. So opening the page alone writes nothing to the server.
  const dirty = ready && hash !== (savedHash ?? initialHash)

  const guessTotal = guessIds.size
  const guessDone = useMemo(() => {
    const left = items.filter((i) => guessIds.has(i.id) && !i.mine).length
    return guessTotal - left
  }, [items, guessIds, guessTotal])

  const update = useCallback((id: string, patch: Partial<Item>) => {
    setItems((all) => all.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  }, [])

  // A new change clears the toast, so its undo always takes back the newest change.
  const snap = () => {
    setPast((p) => [...p.slice(-49), { items, removed }])
    setToast(null)
  }
  const undo = () => {
    const last = past[past.length - 1]
    if (!last) return
    setPast((p) => p.slice(0, -1))
    setItems(last.items)
    setRemoved(last.removed)
    setToast(null)
    setOpenId(null)
  }

  const move = (id: string, column: Column) => {
    const it = items.find((i) => i.id === id)
    if (!it || it.column === column) return
    snap()
    // A moved role goes to the end of its new column.
    setItems((all) => [...all.filter((i) => i.id !== id), { ...it, column, mine: true }])
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }))
  }

  const flash = (text: string, undoable?: boolean) => {
    setToast({ text, undoable })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), undoable ? 7000 : 2500)
  }

  const remove = (id: string) => {
    const it = items.find((i) => i.id === id)
    if (!it) return
    snap()
    setItems((all) => all.filter((i) => i.id !== id))
    setRemoved((r) => [it, ...r.filter((x) => x.id !== id)])
    flash(`״${it.title}״ הוסר`, true)
    setOpenId(null)
  }

  const restore = (id: string) => {
    const it = removed.find((x) => x.id === id)
    if (!it) return
    snap()
    setRemoved((r) => r.filter((x) => x.id !== id))
    setItems((all) => (all.some((i) => i.id === id) ? all : [...all, it]))
    setToast(null)
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }))
  }

  const add = (column: Column, title: string) => {
    const t = tidy(title)
    if (!t) return
    snap()
    const id = newId()
    setItems((all) => [...all, { id, title: t, column, mine: true }])
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }))
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  )

  const onDragStart = (e: DragStartEvent) => setDragId(String(e.active.id))
  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null)
    // A column, or on a phone the tab of a plan.
    const to = e.over ? (String(e.over.id).replace(/^tab:/, "") as Column) : undefined
    const it = items.find((i) => i.id === String(e.active.id))
    if (!to || !it || it.column === to) return
    move(it.id, to)
    flash(`״${it.title}״ עבר ל${columns.find((c) => c.id === to)?.label ?? ""}`, true)
  }

  // ---------- autosave ----------
  // The latest board for the save callbacks, which outlive the render that made them.
  const live = useRef({ items, hash, dirty, boardId })
  useEffect(() => {
    live.current = { items, hash, dirty, boardId }
  }, [items, hash, dirty, boardId])
  const inFlight = useRef(false)
  const retryWait = useRef(0)
  const flushedHash = useRef<string | null>(null)
  const rejectedHash = useRef<string | null>(null)
  const lastRev = useRef(0)

  // Sends the current board. The revision is the send time (never going back), so the
  // server keeps the newest of two saves that cross. "rejected" means the server refused
  // this board itself; sending it again cannot help.
  const post = useCallback(async (keepalive: boolean): Promise<{ hash: string; failed?: "retry" | "rejected" }> => {
    const { items: list, hash: h, boardId: id } = live.current
    if (!id) return { hash: h, failed: "retry" }
    lastRev.current = Math.max(Date.now(), lastRev.current + 1)
    const test = new URLSearchParams(window.location.search).get("test") === "1"
    try {
      const res = await fetch(window.location.pathname.replace(/\/$/, "") + "/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive,
        body: JSON.stringify({
          boardId: id,
          rev: lastRev.current,
          items: list.map(({ id, title, column, mine, ok }) => ({ id, title, column, mine, ...(ok ? { ok: true } : {}) })),
          website: honeypot.current?.value ?? "",
          ...(test ? { test: true } : {}),
        }),
      })
      if (res.ok) return { hash: h }
      return { hash: h, failed: [400, 403, 413, 415].includes(res.status) ? "rejected" : "retry" }
    } catch {
      return { hash: h, failed: "retry" }
    }
  }, [])

  const saved = useCallback((h: string) => {
    setSavedHash(h)
    setSavedAt(Date.now())
  }, [])

  const save = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setSaving("sending")
    const r = await post(false)
    inFlight.current = false
    if (!r.failed) {
      retryWait.current = 0
      rejectedHash.current = null
      saved(r.hash)
      setSaving("idle")
    } else if (r.failed === "rejected") {
      // Wait for a change to this board instead of sending it again.
      retryWait.current = 0
      rejectedHash.current = r.hash
      setSaving("rejected")
    } else {
      retryWait.current = Math.min(retryWait.current ? retryWait.current * 2 : QUIET_MS, RETRY_MAX_MS)
      setSaving("retry")
    }
  }, [post, saved])

  // A failed save keeps trying, waiting longer each time, until one gets through.
  useEffect(() => {
    if (saving !== "retry") return
    const t = setTimeout(() => void save(), retryWait.current)
    return () => clearTimeout(t)
  }, [saving, save])

  // A save after each quiet period. While a save is out or waiting to retry, that one
  // carries the newest board, and the next change after it starts a new quiet period.
  useEffect(() => {
    if (!dirty || (saving !== "idle" && saving !== "rejected") || hash === rejectedHash.current) return
    const t = setTimeout(() => void save(), QUIET_MS)
    return () => clearTimeout(t)
  }, [dirty, hash, saving, save])

  // Leaving or hiding the page sends unsaved changes at once; keepalive lets the
  // request finish after the tab closes.
  useEffect(() => {
    const flush = () => {
      const { dirty: d, hash: h } = live.current
      if (!d || flushedHash.current === h) return
      flushedHash.current = h
      void post(true).then((r) => {
        if (r.failed) {
          flushedHash.current = null
          return
        }
        saved(r.hash)
        if (rejectedHash.current) {
          rejectedHash.current = null
          setSaving((v) => (v === "rejected" ? "idle" : v))
        }
      })
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush()
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("pagehide", flush)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("pagehide", flush)
    }
  }, [post, saved])

  const open = items.find((i) => i.id === openId) ?? null
  const dragging = items.find((i) => i.id === dragId) ?? null
  const colorOf = (c: Column) => `var(--c-${c})`

  const status =
    saving === "retry"
      ? "השמירה לא הצליחה, מנסה שוב"
      : saving === "rejected"
        ? "השמירה לא הצליחה. רעננו את הדף ונסו שוב."
        : saving === "sending" || dirty
          ? "שומר…"
          : savedAt
            ? `נשמר ✓ ${new Date(savedAt).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}`
            : "השינויים נשמרים אוטומטית"

  return (
    <main className="rs-main" data-ready={ready ? "1" : "0"}>
      <header className="rs-head">
        <div className="rs-head-top">
          {/* Undo sits first, at the top right, in the same place as the tree's. */}
          <button type="button" className="rs-undo" disabled={past.length === 0} onClick={undo}>
            <UndoIcon />
            חזור
          </button>
          <h1>איזו תוכנית חיסונים לכל תפקיד?</h1>
          <div className="rs-head-tools">
            <button
              type="button"
              className="rs-help"
              aria-label="איך זה עובד"
              onClick={() => {
                setIntroStep(0)
                setSeenIntro(false)
              }}
            >
              ?
            </button>
          </div>
        </div>
        <p className="rs-sub">סידרנו את התפקידים לפי מה שאנחנו יודעים. העבירו כל תפקיד למקום הנכון. הכול נשמר מעצמו.</p>
        <div className="rs-legend">
          <span className="rs-chip rs-chip--guess rs-chip--static" style={{ ["--c" as string]: "var(--c-neutral)" }}>
            <span className="rs-mark" aria-hidden>?</span>הניחוש שלנו
          </span>
          <span className="rs-chip rs-chip--mine rs-chip--static" style={{ ["--c" as string]: "var(--c-neutral)" }}>
            <span className="rs-mark" aria-hidden>✓</span>שלכם
          </span>
          {issueCount > 0 && (
            <span className="rs-chip rs-chip--static" style={{ ["--c" as string]: "var(--c-neutral)" }}>
              <span className="rs-flag" aria-hidden>!</span>לבירור ({issueCount})
            </span>
          )}
        </div>
        <div className="rs-progress" aria-live="polite">
          <div className="rs-bar">
            <div className="rs-bar-fill" style={{ width: `${guessTotal ? (guessDone / guessTotal) * 100 : 100}%` }} />
          </div>
          <span className="rs-progress-text">
            {guessDone === guessTotal ? "כל הניחושים נבדקו" : `נבדקו ${guessDone} מתוך ${guessTotal} ניחושים`}
          </span>
        </div>
      </header>

      <DndContext id="rs-board" sensors={sensors} collisionDetection={collision} autoScroll={!narrow} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
        {narrow && (
          <div className="rs-tabs" role="group" aria-label="תוכניות">
            {columns.map((c) => (
              <PlanTab key={c.id} col={c} count={items.filter((i) => i.column === c.id).length} active={tab === c.id} onPick={() => setTab(c.id)} />
            ))}
          </div>
        )}
        <div className={`rs-grid ${narrow ? "rs-grid--tabs" : ""}`}>
          {columns
            .filter((c) => !narrow || c.id === tab)
            .map((c) => (
            <ColumnBox
              key={c.id}
              col={c}
              items={solidFirst(items.filter((i) => i.column === c.id))}
              landed={landed}
              dragId={dragId}
              flagged={flagged}
              onOpen={setOpenId}
              onAdd={add}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" }}>
          {dragging ? (
            <span
              className={`rs-chip rs-chip--lifted ${dragging.mine ? "rs-chip--mine" : "rs-chip--guess"} ${longWord(dragging.title) ? "rs-chip--long" : ""}`}
              style={{ ["--c" as string]: colorOf(dragging.column) }}
            >
              <span className="rs-mark" aria-hidden>{dragging.mine ? "✓" : "?"}</span>
              {dragging.title}
              {flagged(dragging) && <span className="rs-flag" aria-hidden>!</span>}
            </span>
          ) : null}
        </DragOverlay>
      </DndContext>

      {removed.length > 0 && (
        <section className="rs-removed" aria-label="תפקידים שהוסרו">
          <span className="rs-removed-label">הוסרו:</span>
          {removed.map((r) => (
            <button key={r.id} type="button" className="rs-removed-item" onClick={() => restore(r.id)} title="החזרה ללוח">
              {r.title} <span aria-hidden>↺</span>
            </button>
          ))}
        </section>
      )}

      <div className="rs-savebar">
        <span className={`rs-status ${saving === "retry" || saving === "rejected" ? "rs-status--bad" : ""}`} aria-live="polite">
          {status}
        </span>
        <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" className="rs-hp" aria-hidden />
      </div>

      {toast && (
        <div className="rs-toast" role="status">
          <span>{toast.text}</span>
          {toast.undoable && (
            <button type="button" onClick={undo}>
              ביטול
            </button>
          )}
        </div>
      )}

      {open && (
        <Sheet
          key={open.id}
          item={open}
          columns={columns}
          isGuess={!open.mine}
          onClose={() => setOpenId(null)}
          onPlan={(c) => {
            // The plan it is already in, chosen again, confirms it there.
            if (c !== open.column) {
              move(open.id, c)
              flash(`״${open.title}״ עבר ל${columns.find((x) => x.id === c)?.label ?? ""}`, true)
            } else if (!open.mine) {
              snap()
              update(open.id, { mine: true })
              setLanded((l) => ({ id: open.id, n: (l?.n ?? 0) + 1 }))
            }
            setOpenId(null)
          }}
          onYes={() => {
            if (open.ok) return
            snap()
            update(open.id, { ok: true })
          }}
          onNo={() => remove(open.id)}
          onRename={(t) => {
            const v = tidy(t)
            if (!v || v === open.title) return
            snap()
            update(open.id, { title: v, mine: true, ok: true })
          }}
        />
      )}

      {ready && !seenIntro && (
        <Intro
          step={introStep}
          onNext={() => setIntroStep((s) => s + 1)}
          onDone={() => {
            setSeenIntro(true)
            setIntroStep(0)
          }}
        />
      )}
    </main>
  )
}

// A plan's tab on a phone: picks the plan shown, and takes a role dropped on it.
function PlanTab({ col, count, active, onPick }: { col: ColumnDef; count: number; active: boolean; onPick: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: "tab:" + col.id })
  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-pressed={active}
      className={`rs-tab ${active ? "rs-tab--on" : ""} ${isOver ? "rs-tab--over" : ""}`}
      style={{ ["--c" as string]: `var(--c-${col.id})`, ["--t" as string]: `var(--t-${col.id})` }}
      onClick={onPick}
    >
      <span className="rs-tab-label">{col.label}</span>
      <span className="rs-tab-hint">{HINT[col.id]}</span>
      <span className="rs-tab-count">{count}</span>
    </button>
  )
}

function ColumnBox({
  col,
  items,
  landed,
  dragId,
  flagged,
  onOpen,
  onAdd,
}: {
  col: ColumnDef
  items: Item[]
  landed: { id: string; n: number } | null
  dragId: string | null
  flagged: (i: Item) => boolean
  onOpen: (id: string) => void
  onAdd: (column: Column, title: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id })
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState("")
  const closed = useRef(false)

  const open = () => {
    closed.current = false
    setAdding(true)
  }
  // Enter, Escape and blur can all end one edit; only the first one counts.
  const finish = (keep: boolean) => {
    if (closed.current) return
    closed.current = true
    if (keep && tidy(draft)) onAdd(col.id, draft)
    setDraft("")
    setAdding(false)
  }

  return (
    <section
      ref={setNodeRef}
      className={`rs-col rs-col--${col.id} ${isOver ? "rs-col--over" : ""}`}
      style={{ ["--c" as string]: `var(--c-${col.id})`, ["--t" as string]: `var(--t-${col.id})` }}
      aria-label={col.label}
    >
      <div className="rs-col-head">
        <h2>{col.label}</h2>
        <p className="rs-hint">{HINT[col.id]}</p>
      </div>
      <div className="rs-chips">
        {items.map((i, n) => (
          <Fragment key={i.id}>
            {/* A row break, so the dashed guesses start below the last solid box. */}
            {n > 0 && !i.mine && items[n - 1].mine && <span className="rs-break" aria-hidden />}
            <Chip key={landed?.id === i.id ? `${i.id}-${landed.n}` : i.id} item={i} pulse={landed?.id === i.id ? landed.n : 0} hidden={dragId === i.id} flagged={flagged(i)} onOpen={onOpen} />
          </Fragment>
        ))}
        {items.length === 0 && !adding && <span className="rs-empty">גררו לכאן</span>}
      </div>
      {adding ? (
        <form
          className="rs-add-form"
          onSubmit={(e) => {
            e.preventDefault()
            finish(true)
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={MAX_TITLE}
            placeholder="שם התפקיד"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => finish(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") finish(false)
            }}
          />
        </form>
      ) : (
        <button type="button" className="rs-add" onClick={open}>
          + הוספת תפקיד
        </button>
      )}
    </section>
  )
}

function Chip({
  item,
  pulse,
  hidden,
  flagged,
  onOpen,
}: {
  item: Item
  pulse: number
  hidden: boolean
  flagged: boolean
  onOpen: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: item.id })
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      className={`rs-chip ${item.mine ? "rs-chip--mine" : "rs-chip--guess"} ${hidden ? "rs-chip--ghost" : ""} ${pulse ? "rs-chip--land" : ""} ${longWord(item.title) ? "rs-chip--long" : ""}`}
      onClick={() => onOpen(item.id)}
      aria-label={`${item.title}${item.mine ? "" : ", ניחוש שלנו"}${flagged ? ", לבירור" : ""}`}
    >
      <span className="rs-mark" aria-hidden>{item.mine ? "✓" : "?"}</span>
      {item.title}
      {flagged && <span className="rs-flag" aria-hidden>!</span>}
    </button>
  )
}

function Sheet({
  item,
  columns,
  isGuess,
  onClose,
  onPlan,
  onYes,
  onNo,
  onRename,
}: {
  item: Item
  columns: ColumnDef[]
  isGuess: boolean
  onClose: () => void
  onPlan: (c: Column) => void
  onYes: () => void
  onNo: () => void
  onRename: (t: string) => void
}) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(item.title)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div className="rs-scrim" onClick={onClose}>
      <div
        className="rs-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
        onClick={(e) => e.stopPropagation()}
        style={{ ["--c" as string]: `var(--c-${item.column})` }}
      >
        <div className="rs-sheet-title">
          <span className={`rs-chip rs-chip--static ${isGuess ? "rs-chip--guess" : "rs-chip--mine"}`}>
            <span className="rs-mark" aria-hidden>{isGuess ? "?" : "✓"}</span>
            {item.title}
          </span>
        </div>

        <p className="rs-sheet-q" id="rs-q-exists">האם קיים תפקיד כזה?</p>
        <div className="rs-answers" role="group" aria-labelledby="rs-q-exists">
          <button type="button" className="rs-answer" aria-pressed={item.ok === true} onClick={onYes}>
            כן
          </button>
          <button type="button" className="rs-answer" onClick={onNo}>
            לא
          </button>
          <button type="button" className="rs-answer" onClick={() => setRenaming(true)}>
            שם אחר לתפקיד
          </button>
        </div>
        {renaming && (
          <form
            className="rs-rename"
            onSubmit={(e) => {
              e.preventDefault()
              onRename(name)
              setRenaming(false)
            }}
          >
            <input autoFocus value={name} maxLength={MAX_TITLE} onChange={(e) => setName(e.target.value)} aria-label="השם הנכון" />
            <button type="submit" className="rs-btn rs-btn--solid">
              שמירה
            </button>
          </form>
        )}

        <p className="rs-sheet-q" id="rs-q-plan">איזו תוכנית חיסונים?</p>
        <div className="rs-moves" role="group" aria-labelledby="rs-q-plan">
          {columns.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`rs-move ${c.id === item.column ? "rs-move--here" : ""}`}
              style={{ ["--c" as string]: `var(--c-${c.id})`, ["--t" as string]: `var(--t-${c.id})` }}
              aria-pressed={c.id === item.column}
              onClick={() => onPlan(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="rs-sheet-actions">
          <button type="button" className="rs-btn rs-btn--ghost" onClick={onClose}>
            סגירה
          </button>
        </div>
      </div>
    </div>
  )
}

const INTRO = [
  {
    title: "מעבירים תפקיד למקום הנכון",
    text: "גוררים אותו לעמודה אחרת. בטלפון: נוגעים בתפקיד ובוחרים, או לוחצים לחיצה ארוכה וגוררים אותו אל הלשונית של תוכנית אחרת.",
  },
  {
    title: "מקווקו זה ניחוש שלנו",
    text: "קו מלא זה מה שכבר שלכם. כשמזיזים ניחוש או מאשרים אותו, הוא הופך לשלכם.",
  },
  {
    title: "אפשר גם להוסיף, לשנות ולהסיר",
    text: "תפקיד שאין אצלכם מסירים, ושם לא נכון משנים. כל שינוי נשמר מעצמו, אין כפתור שמירה, ושום דבר לא הולך לאיבוד.",
  },
]

function Intro({ step, onNext, onDone }: { step: number; onNext: () => void; onDone: () => void }) {
  const s = INTRO[Math.min(step, INTRO.length - 1)]
  const last = step >= INTRO.length - 1
  return (
    <div className="rs-scrim rs-scrim--intro">
      <div className="rs-intro" role="dialog" aria-modal="true" aria-label={s.title}>
        <div className={`rs-intro-art rs-intro-art--${step}`} aria-hidden>
          {step === 0 && (
            <>
              <span className="rs-mini rs-mini--a" />
              <span className="rs-mini rs-mini--b" />
              <span className="rs-chip rs-chip--mine rs-chip--static rs-fly" style={{ ["--c" as string]: "var(--c-basic)" }}>
                <span className="rs-mark">✓</span>דיאטן
              </span>
            </>
          )}
          {step === 1 && (
            <div className="rs-intro-pair">
              <span className="rs-chip rs-chip--guess rs-chip--static" style={{ ["--c" as string]: "var(--c-extended)" }}>
                <span className="rs-mark">?</span>ניחוש
              </span>
              <span className="rs-arrow">←</span>
              <span className="rs-chip rs-chip--mine rs-chip--static" style={{ ["--c" as string]: "var(--c-extended)" }}>
                <span className="rs-mark">✓</span>שלכם
              </span>
            </div>
          )}
          {step === 2 && (
            <div className="rs-intro-pair">
              <span className="rs-intro-btn">+ הוספת תפקיד</span>
              <span className="rs-intro-saved">נשמר ✓</span>
            </div>
          )}
        </div>
        <h2>{s.title}</h2>
        <p>{s.text}</p>
        <div className="rs-intro-foot">
          <div className="rs-dots">
            {INTRO.map((_, i) => (
              <span key={i} className={i === step ? "on" : ""} />
            ))}
          </div>
          <div className="rs-intro-btns">
            {!last && (
              <button type="button" className="rs-btn rs-btn--ghost" onClick={onDone}>
                דילוג
              </button>
            )}
            <button type="button" className="rs-btn rs-btn--solid" onClick={last ? onDone : onNext} autoFocus>
              {last ? "מתחילים" : "הבא"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
