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

export type StartRole = { id: string; title: string; startColumn: Column; guess: boolean }
type ColumnDef = { id: Column; label: string }
type Item = { id: string; title: string; column: Column; mine: boolean }
type Stored = { v: 1; items: Item[]; removed: Item[]; seenIntro: boolean; sentHash: string | null; sentAt: number | null }

const HINT: Record<Column, string> = {
  minimum: "בלי מגע עם מטופלים",
  basic: "מגע עם מטופלים",
  extended: "חשיפה לדם",
}

// Bumped when the starting list changes, so a board saved against an old list starts fresh.
const STORAGE_KEY = "rs-board-v3"
const MAX_TITLE = 60
const NEW_ID_RE = /^new-[a-z0-9]{8}$/

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length ? hits : rectIntersection(args)
}

function newId(): string {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789"
  const buf = new Uint8Array(8)
  crypto.getRandomValues(buf)
  return "new-" + Array.from(buf, (b) => abc[b % abc.length]).join("")
}

// Solid boxes (hers or confirmed) above dashed ones (our guesses), each group in its own order.
const solidFirst = (list: Item[]) => [...list.filter((i) => i.mine), ...list.filter((i) => !i.mine)]

// A word this long does not fit a phone column at the normal size; such boxes get smaller text there.
const longWord = (title: string) => title.split(/\s+/).some((w) => w.length > 10)

const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE)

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

  const [items, setItems] = useState<Item[]>(initial)
  const [removed, setRemoved] = useState<Item[]>([])
  const [seenIntro, setSeenIntro] = useState(true)
  const [sentHash, setSentHash] = useState<string | null>(null)
  const [sentAt, setSentAt] = useState<number | null>(null)
  const [ready, setReady] = useState(false)

  const [openId, setOpenId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [landed, setLanded] = useState<{ id: string; n: number } | null>(null)
  const [toast, setToast] = useState<{ text: string; undoId?: string } | null>(null)
  const [introStep, setIntroStep] = useState(0)
  const [saving, setSaving] = useState<"idle" | "sending" | "error" | "limit">("idle")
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
      const kept = s.items.filter(valid)
      const keptRemoved = s.removed.filter(valid)
      const seen = new Set([...kept, ...keptRemoved].map((i) => i.id))
      setItems([...kept, ...initial.filter((i) => !seen.has(i.id))])
      setRemoved(keptRemoved)
      setSeenIntro(s.seenIntro)
      setSentHash(s.sentHash)
      setSentAt(s.sentAt)
    } else {
      setSeenIntro(false)
    }
    setReady(true)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initial, columns])

  useEffect(() => {
    if (ready) writeStored({ v: 1, items, removed, seenIntro, sentHash, sentAt })
  }, [ready, items, removed, seenIntro, sentHash, sentAt])

  const hash = useMemo(() => JSON.stringify(items), [items])
  const dirty = hash !== sentHash

  const guessTotal = guessIds.size
  const guessDone = useMemo(() => {
    const left = items.filter((i) => guessIds.has(i.id) && !i.mine).length
    return guessTotal - left
  }, [items, guessIds, guessTotal])

  const update = useCallback((id: string, patch: Partial<Item>) => {
    setItems((all) => all.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  }, [])

  const move = (id: string, column: Column) => {
    const it = items.find((i) => i.id === id)
    if (!it || it.column === column) return
    // A moved role goes to the end of its new column.
    setItems((all) => [...all.filter((i) => i.id !== id), { ...it, column, mine: true }])
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }))
  }

  const flash = (text: string, undoId?: string) => {
    setToast({ text, undoId })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), undoId ? 7000 : 2500)
  }

  const remove = (id: string) => {
    const it = items.find((i) => i.id === id)
    if (!it) return
    setItems((all) => all.filter((i) => i.id !== id))
    setRemoved((r) => [it, ...r.filter((x) => x.id !== id)])
    flash(`״${it.title}״ הוסר`, id)
    setOpenId(null)
  }

  const restore = (id: string) => {
    const it = removed.find((x) => x.id === id)
    if (!it) return
    setRemoved((r) => r.filter((x) => x.id !== id))
    setItems((all) => (all.some((i) => i.id === id) ? all : [...all, it]))
    setToast((t) => (t?.undoId === id ? null : t))
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }))
  }

  const add = useCallback((column: Column, title: string) => {
    const t = tidy(title)
    if (!t) return
    const id = newId()
    setItems((all) => [...all, { id, title: t, column, mine: true }])
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }))
  }, [])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  )

  const onDragStart = (e: DragStartEvent) => setDragId(String(e.active.id))
  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null)
    const to = e.over?.id as Column | undefined
    if (to) move(String(e.active.id), to)
  }

  async function save() {
    if (saving === "sending") return
    setSaving("sending")
    const test = new URLSearchParams(window.location.search).get("test") === "1"
    const url = window.location.pathname.replace(/\/$/, "") + "/save"
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map(({ id, title, column, mine }) => ({ id, title, column, mine })),
          website: honeypot.current?.value ?? "",
          ...(test ? { test: true } : {}),
        }),
      })
      if (res.ok) {
        setSentHash(hash)
        setSentAt(Date.now())
        setSaving("idle")
      } else {
        setSaving(res.status === 429 ? "limit" : "error")
      }
    } catch {
      setSaving("error")
    }
  }

  const open = items.find((i) => i.id === openId) ?? null
  const dragging = items.find((i) => i.id === dragId) ?? null
  const colorOf = (c: Column) => `var(--c-${c})`

  const status =
    saving === "sending"
      ? "שומר…"
      : saving === "error"
        ? "השמירה לא הצליחה. הכול שמור בדפדפן הזה, נסו שוב בעוד רגע."
        : saving === "limit"
          ? "הרבה שמירות ברצף. נסו שוב בעוד כמה דקות."
          : !sentAt
            ? "השינויים נשמרים בדפדפן הזה. כשמוכנים, לוחצים ״שמירה״."
            : dirty
              ? "יש שינויים שעוד לא נשמרו"
              : `נשמר ✓ ${new Date(sentAt).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}`

  return (
    <main className="rs-main" data-ready={ready ? "1" : "0"}>
      <header className="rs-head">
        <div className="rs-head-top">
          <h1>איזו תוכנית חיסונים לכל תפקיד?</h1>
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
        <p className="rs-sub">סידרנו את התפקידים לפי מה שאנחנו יודעים. העבירו כל תפקיד למקום הנכון, ושמרו.</p>
        <div className="rs-legend">
          <span className="rs-chip rs-chip--guess rs-chip--static" style={{ ["--c" as string]: "var(--c-neutral)" }}>
            <span className="rs-mark" aria-hidden>?</span>הניחוש שלנו
          </span>
          <span className="rs-chip rs-chip--mine rs-chip--static" style={{ ["--c" as string]: "var(--c-neutral)" }}>
            <span className="rs-mark" aria-hidden>✓</span>שלכם
          </span>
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

      <DndContext id="rs-board" sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
        <div className="rs-grid">
          {columns.map((c) => (
            <ColumnBox
              key={c.id}
              col={c}
              items={solidFirst(items.filter((i) => i.column === c.id))}
              landed={landed}
              dragId={dragId}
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
        <span className={`rs-status ${saving === "error" || saving === "limit" ? "rs-status--bad" : ""}`} aria-live="polite">
          {status}
        </span>
        <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" className="rs-hp" aria-hidden />
        <button type="button" className="rs-save" onClick={save} disabled={saving === "sending"}>
          שמירה
        </button>
      </div>

      {toast && (
        <div className="rs-toast" role="status">
          <span>{toast.text}</span>
          {toast.undoId && (
            <button type="button" onClick={() => restore(toast.undoId!)}>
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
          onMove={(c) => {
            move(open.id, c)
            flash(`״${open.title}״ עבר ל${columns.find((x) => x.id === c)?.label ?? ""}`)
            setOpenId(null)
          }}
          onConfirm={() => {
            update(open.id, { mine: true })
            setLanded((l) => ({ id: open.id, n: (l?.n ?? 0) + 1 }))
            setOpenId(null)
          }}
          onRename={(t) => {
            const v = tidy(t)
            if (v && v !== open.title) update(open.id, { title: v, mine: true })
          }}
          onRemove={() => remove(open.id)}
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

function ColumnBox({
  col,
  items,
  landed,
  dragId,
  onOpen,
  onAdd,
}: {
  col: ColumnDef
  items: Item[]
  landed: { id: string; n: number } | null
  dragId: string | null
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
            <Chip key={landed?.id === i.id ? `${i.id}-${landed.n}` : i.id} item={i} pulse={landed?.id === i.id ? landed.n : 0} hidden={dragId === i.id} onOpen={onOpen} />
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
  onOpen,
}: {
  item: Item
  pulse: number
  hidden: boolean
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
      aria-label={`${item.title}${item.mine ? "" : ", ניחוש שלנו"}`}
    >
      <span className="rs-mark" aria-hidden>{item.mine ? "✓" : "?"}</span>
      {item.title}
    </button>
  )
}

function Sheet({
  item,
  columns,
  isGuess,
  onClose,
  onMove,
  onConfirm,
  onRename,
  onRemove,
}: {
  item: Item
  columns: ColumnDef[]
  isGuess: boolean
  onClose: () => void
  onMove: (c: Column) => void
  onConfirm: () => void
  onRename: (t: string) => void
  onRemove: () => void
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
        {renaming ? (
          <form
            className="rs-rename"
            onSubmit={(e) => {
              e.preventDefault()
              onRename(name)
              setRenaming(false)
            }}
          >
            <input autoFocus value={name} maxLength={MAX_TITLE} onChange={(e) => setName(e.target.value)} aria-label="שם חדש" />
            <button type="submit" className="rs-btn rs-btn--solid">
              שמירה
            </button>
          </form>
        ) : (
          <div className="rs-sheet-title">
            <span className={`rs-chip rs-chip--static ${isGuess ? "rs-chip--guess" : "rs-chip--mine"}`}>
              <span className="rs-mark" aria-hidden>{isGuess ? "?" : "✓"}</span>
              {item.title}
            </span>
            {isGuess && <span className="rs-sheet-note">הניחוש שלנו</span>}
          </div>
        )}

        <p className="rs-sheet-label">להעביר אל</p>
        <div className="rs-moves">
          {columns.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`rs-move ${c.id === item.column ? "rs-move--here" : ""}`}
              style={{ ["--c" as string]: `var(--c-${c.id})`, ["--t" as string]: `var(--t-${c.id})` }}
              disabled={c.id === item.column}
              onClick={() => onMove(c.id)}
            >
              {c.label}
              {c.id === item.column && <small>כאן עכשיו</small>}
            </button>
          ))}
        </div>

        <div className="rs-sheet-actions">
          {isGuess && (
            <button type="button" className="rs-btn rs-btn--solid" onClick={onConfirm}>
              ✓ נכון, להשאיר כאן
            </button>
          )}
          {!renaming && (
            <button type="button" className="rs-btn" onClick={() => setRenaming(true)}>
              שינוי שם
            </button>
          )}
          <button type="button" className="rs-btn rs-btn--danger" onClick={onRemove}>
            הסרה
          </button>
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
    text: "גוררים אותו לעמודה אחרת. בטלפון: לוחצים לחיצה ארוכה וגוררים, או נוגעים בתפקיד ובוחרים לאן.",
  },
  {
    title: "מקווקו זה ניחוש שלנו",
    text: "קו מלא זה מה שכבר שלכם. כשמזיזים ניחוש או מאשרים אותו, הוא הופך לשלכם.",
  },
  {
    title: "אפשר גם להוסיף, לשנות ולהסיר",
    text: "תפקיד שאין אצלכם מסירים, ושם לא נכון משנים. כשמוכנים, לוחצים ״שמירה״. אפשר לשמור כמה פעמים שרוצים, ושום דבר לא הולך לאיבוד.",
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
              <span className="rs-intro-btn rs-intro-btn--solid">שמירה</span>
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
