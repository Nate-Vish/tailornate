"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from "@dnd-kit/core";
import { ListIcon, TreeIcon, UndoIcon } from "./icons";

// The hierarchy under the role board: who reports to whom, by position. Moved by drag
// (onto another position, or onto the top area) or from the sheet a tap opens.
// Saved in this browser and to the server, like the board, under its own id.

export type StartNode = {
  id: string;
  title: string;
  parent: string | null;
  issue?: string;
};
type Node = { id: string; title: string; parent: string | null };
type Snap = { nodes: Node[]; removed: Node[] };
type Stored = {
  v: 1;
  nodes: Node[];
  removed: Node[];
  treeId: string | null;
  savedHash: string | null;
  savedAt: number | null;
};

// v2 and v3, 2026-12-14: the tree was redrawn from the workbook's role names; a stored tree keeps old boxes.
const STORAGE_KEY = "rs-tree-v3";
const VIEW_KEY = "rs-tree-view";
const MAX_TITLE = 60;
const NEW_ID_RE = /^new-[a-z0-9]{8}$/;
const TREE_ID_RE = /^[a-z0-9]{20}$/;
const ROOT = "root";
const QUIET_MS = 2000;
const RETRY_MAX_MS = 60_000;

function randomId(length: number): string {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => abc[b % abc.length]).join("");
}

// The same cleaning as the board and the server: no control, zero-width or bidi characters.
const tidy = (s: string) =>
  s
    .replace(
      /[\u0000-\u001f\u007f-\u009f<>\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TITLE);

function readStored(): Stored | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    return s && s.v === 1 && Array.isArray(s.nodes) && Array.isArray(s.removed)
      ? s
      : null;
  } catch {
    return null;
  }
}

function writeStored(s: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Private mode or blocked storage: the tree still works for this visit.
  }
}

// Every node under id, at any depth.
function descendants(nodes: Node[], id: string): Set<string> {
  const out = new Set<string>();
  const walk = (p: string) => {
    for (const n of nodes) {
      if (n.parent !== p || out.has(n.id)) continue;
      out.add(n.id);
      walk(n.id);
    }
  };
  walk(id);
  return out;
}

// A parent that is missing (removed, or unknown) puts the node at the top, and so does
// being part of a loop, so a stored tree from an older list always draws.
function repair(nodes: Node[]): Node[] {
  const ids = new Set(nodes.map((n) => n.id));
  const fixed = nodes.map((n) =>
    n.parent && ids.has(n.parent) && n.parent !== n.id
      ? n
      : { ...n, parent: null },
  );
  const byId = new Map(fixed.map((n) => [n.id, n]));
  return fixed.map((n) => {
    const seen = new Set<string>();
    let p = n.parent;
    while (p && !seen.has(p)) {
      if (p === n.id) return { ...n, parent: null };
      seen.add(p);
      p = byId.get(p)?.parent ?? null;
    }
    return n;
  });
}

// The tree saves under the same id as this browser's board (its blob is named apart), so
// one person's board and tree read back side by side. A board not yet made gets one.
function boardIdOrNew(): string {
  try {
    const id = (
      JSON.parse(localStorage.getItem("rs-board-v5") ?? "{}") as {
        boardId?: unknown;
      }
    ).boardId;
    if (typeof id === "string" && TREE_ID_RE.test(id)) return id;
  } catch {
    // Unreadable storage: a fresh id.
  }
  return randomId(20);
}

export default function Tree({ start }: { start: StartNode[] }) {
  const initial = useMemo<Node[]>(
    () => start.map(({ id, title, parent }) => ({ id, title, parent })),
    [start],
  );
  const issues = useMemo(
    () => new Map(start.filter((n) => n.issue).map((n) => [n.id, n.issue!])),
    [start],
  );

  const [nodes, setNodes] = useState<Node[]>(initial);
  const [removed, setRemoved] = useState<Node[]>([]);
  const [treeId, setTreeId] = useState<string | null>(null);
  const [savedHash, setSavedHash] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  // The domain heads and the extra roles start folded, so the tree opens short.
  const [closed, setClosed] = useState<Set<string>>(
    () =>
      new Set(
        start
          .filter((n) => n.id.startsWith("t-head-") || n.id === "t-hats")
          .map((n) => n.id),
      ),
  );
  const [view, setView] = useState<"chart" | "list">("chart");
  // Boxes the user has opened keep their fold button, so they can be folded again.
  const [unfolded, setUnfolded] = useState<Set<string>>(() => new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  // While dragging, where the box would go: undefined, nowhere yet; a box id, under it; null,
  // at the top. The tree is drawn as if it were already there.
  const [aim, setAim] = useState<string | null | undefined>(undefined);
  const aimAt = useRef({ x: 0, y: 0 });
  const [narrow, setNarrow] = useState(false);
  const [landed, setLanded] = useState<{ id: string; n: number } | null>(null);
  const [toast, setToast] = useState<{
    text: string;
    undoable?: boolean;
  } | null>(null);
  // Every change can be taken back, newest first, until the page is reloaded.
  const [past, setPast] = useState<Snap[]>([]);
  const [saving, setSaving] = useState<
    "idle" | "sending" | "retry" | "rejected"
  >("idle");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orgRef = useRef<HTMLDivElement | null>(null);

  // On a narrow screen the chart is wider than the page: open it centred on the top box.
  useEffect(() => {
    const el = orgRef.current;
    if (!ready || view !== "chart" || narrow || !el) return;
    const extra = el.scrollWidth - el.clientWidth;
    // In right-to-left the scroll runs from 0 at the right edge into negative numbers.
    if (extra > 0) el.scrollLeft = -extra / 2;
  }, [ready, view, narrow]);

  useEffect(() => {
    const s = readStored();
    /* eslint-disable react-hooks/set-state-in-effect -- browser storage is only readable after mount */
    if (s) {
      const known = new Set(initial.map((n) => n.id));
      const clean = (list: Node[]) =>
        list
          .map((n) => ({
            id: n.id,
            title: typeof n.title === "string" ? tidy(n.title) : "",
            parent: typeof n.parent === "string" ? n.parent : null,
          }))
          .filter((n) => n.title && (known.has(n.id) || NEW_ID_RE.test(n.id)));
      const kept = clean(s.nodes);
      const keptRemoved = clean(s.removed);
      const seen = new Set([...kept, ...keptRemoved].map((n) => n.id));
      setNodes(repair([...kept, ...initial.filter((n) => !seen.has(n.id))]));
      setRemoved(keptRemoved);
      setTreeId(
        typeof s.treeId === "string" && TREE_ID_RE.test(s.treeId)
          ? s.treeId
          : boardIdOrNew(),
      );
      setSavedHash(typeof s.savedHash === "string" ? s.savedHash : null);
      setSavedAt(typeof s.savedAt === "number" ? s.savedAt : null);
    } else {
      setTreeId(boardIdOrNew());
    }
    try {
      if (localStorage.getItem(VIEW_KEY) === "list") setView("list");
    } catch {}
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initial]);

  useEffect(() => {
    if (ready)
      writeStored({ v: 1, nodes, removed, treeId, savedHash, savedAt });
  }, [ready, nodes, removed, treeId, savedHash, savedAt]);

  const hash = useMemo(() => JSON.stringify(nodes), [nodes]);
  const initialHash = useMemo(() => JSON.stringify(initial), [initial]);
  const dirty = ready && hash !== (savedHash ?? initialHash);

  const shown = useMemo(() => {
    const it = dragId ? nodes.find((n) => n.id === dragId) : undefined;
    if (!it || aim === undefined || it.parent === aim) return nodes;
    return [...nodes.filter((n) => n.id !== it.id), { ...it, parent: aim }];
  }, [nodes, dragId, aim]);
  const below = useMemo(
    () => (dragId ? descendants(nodes, dragId) : new Set<string>()),
    [nodes, dragId],
  );
  // The box aimed at and every box above it show open, so the shadow is never folded away.
  const aimPath = useMemo(() => {
    const path = new Set<string>();
    let at = typeof aim === "string" ? aim : null;
    while (at && !path.has(at)) {
      path.add(at);
      const cur = at;
      at = nodes.find((n) => n.id === cur)?.parent ?? null;
    }
    return path;
  }, [nodes, aim]);

  const childrenOf = useMemo(() => {
    const m = new Map<string | null, Node[]>();
    for (const n of shown) m.set(n.parent, [...(m.get(n.parent) ?? []), n]);
    return m;
  }, [shown]);

  // On a phone the chart is drawn downwards, one level under another.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 600px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const flash = (text: string, undoable?: boolean) => {
    setToast({ text, undoable });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(
      () => setToast(null),
      undoable ? 7000 : 3000,
    );
  };

  // A new change clears the toast, so its undo always takes back the newest change.
  const snap = () => {
    setPast((p) => [...p.slice(-49), { nodes, removed }]);
    setToast(null);
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setPast((p) => p.slice(0, -1));
    setNodes(last.nodes);
    setRemoved(last.removed);
    setToast(null);
    setOpenId(null);
  };

  // A box that just moved pulses and is scrolled into view, so the eye finds where it went.
  useEffect(() => {
    if (!landed) return;
    document.querySelector(`[data-node="${landed.id}"]`)?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: "smooth",
    });
  }, [landed]);

  const titleOf = (id: string | null) =>
    id ? (nodes.find((n) => n.id === id)?.title ?? "") : "";

  // Moves a node under another one (null: to the top). It goes last among its new siblings.
  const moveTo = (id: string, parent: string | null) => {
    const it = nodes.find((n) => n.id === id);
    if (!it || it.parent === parent) return;
    if (parent && (parent === id || descendants(nodes, id).has(parent))) {
      flash("אי אפשר להעביר תפקיד אל מתחת לתפקיד שכפוף לו");
      return;
    }
    snap();
    setNodes((all) => [...all.filter((n) => n.id !== id), { ...it, parent }]);
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }));
    if (parent)
      setClosed((c) =>
        c.has(parent) ? new Set([...c].filter((x) => x !== parent)) : c,
      );
    flash(
      parent
        ? `״${it.title}״ עכשיו תחת ״${titleOf(parent)}״`
        : `״${it.title}״ בראש העץ`,
      true,
    );
  };

  // Removing a node keeps the people under it in the tree: they move up to its parent.
  const remove = (id: string) => {
    const it = nodes.find((n) => n.id === id);
    if (!it) return;
    snap();
    setNodes((all) =>
      all
        .filter((n) => n.id !== id)
        .map((n) => (n.parent === id ? { ...n, parent: it.parent } : n)),
    );
    setRemoved((r) => [it, ...r.filter((x) => x.id !== id)]);
    setOpenId(null);
    flash(`״${it.title}״ הוסר`, true);
  };

  const restore = (id: string) => {
    const it = removed.find((x) => x.id === id);
    if (!it) return;
    snap();
    setRemoved((r) => r.filter((x) => x.id !== id));
    setNodes((all) =>
      repair(all.some((n) => n.id === id) ? all : [...all, it]),
    );
    setToast(null);
  };

  const add = (parent: string | null, title: string) => {
    const t = tidy(title);
    if (!t) return;
    snap();
    const id = "new-" + randomId(8);
    // A new box at the top comes first, right under the button that added it.
    setNodes((all) =>
      parent
        ? [...all, { id, title: t, parent }]
        : [{ id, title: t, parent }, ...all],
    );
    setLanded((l) => ({ id, n: (l?.n ?? 0) + 1 }));
    if (parent) setClosed((c) => new Set([...c].filter((x) => x !== parent)));
  };

  const rename = (id: string, title: string) => {
    const t = tidy(title);
    if (!t || t === titleOf(id)) return;
    snap();
    setNodes((all) => all.map((n) => (n.id === id ? { ...n, title: t } : n)));
    setToast(null);
  };

  const pickView = (v: "chart" | "list") => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  const toggle = (id: string) => {
    setUnfolded((u) => (u.has(id) ? u : new Set(u).add(id)));
    setClosed((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
  );
  const onDragMove = (e: DragMoveEvent) => {
    const over = e.over ? String(e.over.id) : null;
    // Between boxes, or over itself or one of its own people: the last aim stays.
    if (!over) return;
    let next: string | null;
    if (over === ROOT) next = null;
    else {
      const t = over.replace(/^on:/, "");
      if (t === String(e.active.id) || below.has(t)) return;
      next = t;
    }
    if (next === aim) return;
    // The aim changes only after the pointer has moved since the last change, so a tree that
    // reflows under a still pointer cannot flicker between two places.
    const d = e.delta;
    if (Math.hypot(d.x - aimAt.current.x, d.y - aimAt.current.y) < 14) return;
    aimAt.current = { x: d.x, y: d.y };
    setAim(next);
  };
  const endDrag = () => {
    setDragId(null);
    setAim(undefined);
    aimAt.current = { x: 0, y: 0 };
  };
  // It lands where the shadow shows it, whatever is under the pointer at the moment of release.
  const onDragEnd = (e: DragEndEvent) => {
    const to = aim;
    const open = aimPath;
    endDrag();
    if (to === undefined) return;
    moveTo(String(e.active.id), to);
    setClosed((c) => new Set([...c].filter((x) => !open.has(x))));
  };

  // ---------- autosave, as on the board ----------
  const live = useRef({ nodes, hash, dirty, treeId });
  useEffect(() => {
    live.current = { nodes, hash, dirty, treeId };
  }, [nodes, hash, dirty, treeId]);
  const inFlight = useRef(false);
  const retryWait = useRef(0);
  const flushedHash = useRef<string | null>(null);
  const rejectedHash = useRef<string | null>(null);
  const lastRev = useRef(0);

  const post = useCallback(
    async (
      keepalive: boolean,
    ): Promise<{ hash: string; failed?: "retry" | "rejected" }> => {
      const { nodes: list, hash: h, treeId: id } = live.current;
      if (!id) return { hash: h, failed: "retry" };
      lastRev.current = Math.max(Date.now(), lastRev.current + 1);
      const test =
        new URLSearchParams(window.location.search).get("test") === "1";
      try {
        const res = await fetch(
          window.location.pathname.replace(/\/$/, "") + "/save",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            keepalive,
            body: JSON.stringify({
              kind: "tree",
              boardId: id,
              rev: lastRev.current,
              nodes: list,
              ...(test ? { test: true } : {}),
            }),
          },
        );
        if (res.ok) return { hash: h };
        return {
          hash: h,
          failed: [400, 403, 413, 415].includes(res.status)
            ? "rejected"
            : "retry",
        };
      } catch {
        return { hash: h, failed: "retry" };
      }
    },
    [],
  );

  const saved = useCallback((h: string) => {
    setSavedHash(h);
    setSavedAt(Date.now());
  }, []);

  const save = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving("sending");
    const r = await post(false);
    inFlight.current = false;
    if (!r.failed) {
      retryWait.current = 0;
      rejectedHash.current = null;
      saved(r.hash);
      setSaving("idle");
    } else if (r.failed === "rejected") {
      retryWait.current = 0;
      rejectedHash.current = r.hash;
      setSaving("rejected");
    } else {
      retryWait.current = Math.min(
        retryWait.current ? retryWait.current * 2 : QUIET_MS,
        RETRY_MAX_MS,
      );
      setSaving("retry");
    }
  }, [post, saved]);

  useEffect(() => {
    if (saving !== "retry") return;
    const t = setTimeout(() => void save(), retryWait.current);
    return () => clearTimeout(t);
  }, [saving, save]);

  useEffect(() => {
    if (
      !dirty ||
      (saving !== "idle" && saving !== "rejected") ||
      hash === rejectedHash.current
    )
      return;
    const t = setTimeout(() => void save(), QUIET_MS);
    return () => clearTimeout(t);
  }, [dirty, hash, saving, save]);

  useEffect(() => {
    const flush = () => {
      const { dirty: d, hash: h } = live.current;
      if (!d || flushedHash.current === h) return;
      flushedHash.current = h;
      void post(true).then((r) => {
        if (r.failed) {
          flushedHash.current = null;
          return;
        }
        saved(r.hash);
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [post, saved]);

  const status =
    saving === "retry"
      ? "השמירה לא הצליחה, מנסה שוב"
      : saving === "rejected"
        ? "השמירה לא הצליחה. רעננו את הדף ונסו שוב."
        : saving === "sending" || dirty
          ? "שומר…"
          : savedAt
            ? `נשמר ✓ ${new Date(savedAt).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}`
            : "השינויים נשמרים אוטומטית";

  const open = nodes.find((n) => n.id === openId) ?? null;
  const dragging = nodes.find((n) => n.id === dragId) ?? null;
  // While dragging, the dragged box shows as a dashed shadow where it will land, and the box
  // it will come under is marked.
  const chipKey = (id: string) => `${id}-${landed?.id === id ? landed.n : 0}`;
  const chipProps = (id: string) => ({
    pulse: landed?.id === id ? landed.n : 0,
    shadow: dragId === id,
    target: dragId !== null && aim === id,
  });
  const isShut = (id: string) => closed.has(id) && !aimPath.has(id);

  const branch = (parent: string | null, depth: number): ReactNode =>
    (childrenOf.get(parent) ?? []).map((n) => {
      const kids = childrenOf.get(n.id)?.length ?? 0;
      const shut = isShut(n.id);
      return (
        <li key={n.id}>
          <div className="rs-node" style={{ ["--d" as string]: depth }}>
            {kids ? (
              <button
                type="button"
                className="rs-node-toggle"
                aria-label={
                  shut ? `פתיחה של ${n.title}` : `סגירה של ${n.title}`
                }
                aria-expanded={!shut}
                onClick={() => toggle(n.id)}
              >
                {shut ? "◂" : "▾"}
              </button>
            ) : (
              <span
                className="rs-node-toggle rs-node-toggle--none"
                aria-hidden
              />
            )}
            <NodeChip
              key={chipKey(n.id)}
              {...chipProps(n.id)}
              node={n}
              flagged={issues.has(n.id)}
              count={shut ? descendants(shown, n.id).size : 0}
              onOpen={setOpenId}
            />
          </div>
          {kids > 0 && !shut && <ul>{branch(n.id, depth + 1)}</ul>}
        </li>
      );
    });

  // The chart: boxes joined by lines. Three or more siblings with at most one level under each
  // sit together in one dashed group, so a long list of heads stays narrow; a member opened
  // there shows its people as a short list inside the group.
  const shallow = (id: string) =>
    (childrenOf.get(id) ?? []).every(
      (c) => (childrenOf.get(c.id)?.length ?? 0) === 0,
    );
  const chart = (
    parent: string | null,
    depth = 0,
    inGroup = false,
  ): ReactNode => {
    const kids = childrenOf.get(parent) ?? [];
    const stack =
      !inGroup &&
      parent !== null &&
      kids.length >= 3 &&
      kids.every((k) => shallow(k.id));
    return (
      <ul
        aria-label={parent === null ? "מי כפוף למי" : undefined}
        className={
          parent === null
            ? "rs-org-root"
            : inGroup
              ? "rs-org-sub"
              : stack
                ? "rs-org-stack"
                : undefined
        }
      >
        {kids.map((n) => {
          const kidCount = childrenOf.get(n.id)?.length ?? 0;
          const has = kidCount > 0;
          const shut = isShut(n.id);
          // A plain chain needs no fold button; a folded box, three or more under one box, or a
          // member of a group does.
          const foldable =
            has && (shut || kidCount >= 3 || stack || unfolded.has(n.id));
          return (
            <li key={n.id} data-depth={Math.min(depth, 2)}>
              <NodeChip
                key={chipKey(n.id)}
                {...chipProps(n.id)}
                node={n}
                box
                flagged={issues.has(n.id)}
                count={0}
                onOpen={setOpenId}
              />
              {foldable && (
                <button
                  type="button"
                  className="rs-org-fold"
                  dir="ltr"
                  aria-expanded={!shut}
                  aria-label={
                    shut ? `פתיחה של ${n.title}` : `סגירה של ${n.title}`
                  }
                  onClick={() => toggle(n.id)}
                >
                  {shut ? `+${descendants(shown, n.id).size}` : "−"}
                </button>
              )}
              {has && !shut && chart(n.id, depth + 1, stack)}
            </li>
          );
        })}
      </ul>
    );
  };

  // The chart on a phone: each level under the one above it, joined by lines on the right.
  const vtree = (parent: string | null, depth: number): ReactNode =>
    (childrenOf.get(parent) ?? []).map((n) => {
      const has = (childrenOf.get(n.id)?.length ?? 0) > 0;
      const shut = isShut(n.id);
      return (
        <li key={n.id} data-depth={Math.min(depth, 2)}>
          <div className="rs-vrow">
            <NodeChip
              key={chipKey(n.id)}
              {...chipProps(n.id)}
              node={n}
              box
              flagged={issues.has(n.id)}
              count={0}
              onOpen={setOpenId}
            />
            {has && (
              <button
                type="button"
                className="rs-org-fold"
                dir="ltr"
                aria-expanded={!shut}
                aria-label={
                  shut ? `פתיחה של ${n.title}` : `סגירה של ${n.title}`
                }
                onClick={() => toggle(n.id)}
              >
                {shut ? `+${descendants(shown, n.id).size}` : "−"}
              </button>
            )}
          </div>
          {has && !shut && <ul>{vtree(n.id, depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <section
      className="rs-tree"
      aria-labelledby="rs-tree-title"
      data-ready={ready ? "1" : "0"}
    >
      <div className="rs-tree-head">
        <div className="rs-head-top">
          <button
            type="button"
            className="rs-undo"
            disabled={past.length === 0}
            onClick={undo}
          >
            <UndoIcon />
            חזור
          </button>
          <h2 id="rs-tree-title">מי כפוף למי?</h2>
        </div>
        <div className="rs-tree-tools">
          <div className="rs-viewseg" role="group" aria-label="תצוגה">
            <button
              type="button"
              aria-pressed={view === "chart"}
              onClick={() => pickView("chart")}
            >
              <TreeIcon />
              עץ
            </button>
            <button
              type="button"
              aria-pressed={view === "list"}
              onClick={() => pickView("list")}
            >
              <ListIcon />
              רשימה
            </button>
          </div>
          <AddLine
            label="+ תפקיד"
            className="rs-tool-add"
            onAdd={(t) => add(null, t)}
          />
        </div>
        <p className="rs-sub">
          גוררים תפקיד אל התפקיד שמעליו, או נוגעים בו ובוחרים. אפשר גם להוסיף,
          לשנות שם ולהסיר.
        </p>
      </div>
      <DndContext
        id="rs-tree"
        sensors={sensors}
        collisionDetection={pointerWithin}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={(e) => {
          endDrag();
          setDragId(String(e.active.id));
        }}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={endDrag}
      >
        <div className="rs-tree-body">
          <TopZone
            active={dragId !== null}
            aimed={dragId !== null && aim === null}
          />
          {view === "chart" && narrow ? (
            <div className="rs-vwrap">
              <ul className="rs-vtree" aria-label="מי כפוף למי">
                {vtree(null, 0)}
              </ul>
            </div>
          ) : view === "chart" ? (
            <div className="rs-org-wrap" ref={orgRef}>
              <div className="rs-org">{chart(null)}</div>
            </div>
          ) : (
            <ul className="rs-tree-list" aria-label="מי כפוף למי">
              {branch(null, 0)}
            </ul>
          )}
        </div>
        <DragOverlay
          dropAnimation={{ duration: 160, easing: "cubic-bezier(.2,.8,.2,1)" }}
        >
          {dragging ? (
            <span
              className={`rs-node-chip rs-node-chip--lifted ${view === "chart" ? "rs-org-box" : ""}`}
            >
              {dragging.title}
            </span>
          ) : null}
        </DragOverlay>
      </DndContext>

      {removed.length > 0 && (
        <div className="rs-removed" aria-label="תפקידים שהוסרו מהעץ">
          <span className="rs-removed-label">הוסרו:</span>
          {removed.map((r) => (
            <button
              key={r.id}
              type="button"
              className="rs-removed-item"
              onClick={() => restore(r.id)}
              title="החזרה לעץ"
            >
              {r.title} <span aria-hidden>↺</span>
            </button>
          ))}
        </div>
      )}

      <p
        className={`rs-tree-status ${saving === "retry" || saving === "rejected" ? "rs-status--bad" : ""}`}
        aria-live="polite"
      >
        {status}
      </p>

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
        <NodeSheet
          key={open.id}
          node={open}
          issue={issues.get(open.id)}
          nodes={nodes}
          onClose={() => setOpenId(null)}
          onMove={(p) => {
            moveTo(open.id, p);
            setOpenId(null);
          }}
          onAdd={(t) => add(open.id, t)}
          onRename={(t) => rename(open.id, t)}
          onRemove={() => remove(open.id)}
        />
      )}
    </section>
  );
}

function TopZone({ active, aimed }: { active: boolean; aimed: boolean }) {
  const { setNodeRef } = useDroppable({ id: ROOT });
  return (
    <div
      ref={setNodeRef}
      className={`rs-tree-top ${active ? "rs-tree-top--on" : ""} ${aimed ? "rs-tree-top--over" : ""}`}
    >
      {active ? "לשחרר כאן כדי לשים בראש העץ" : null}
    </div>
  );
}

function NodeChip({
  node,
  box = false,
  flagged,
  count,
  shadow = false,
  target = false,
  pulse = 0,
  onOpen,
}: {
  node: Node;
  box?: boolean;
  flagged: boolean;
  count: number;
  shadow?: boolean;
  target?: boolean;
  pulse?: number;
  onOpen: (id: string) => void;
}) {
  const drag = useDraggable({ id: node.id });
  const drop = useDroppable({ id: "on:" + node.id });
  const ref = (el: HTMLElement | null) => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };
  return (
    <button
      ref={ref}
      type="button"
      {...drag.attributes}
      {...drag.listeners}
      data-node={node.id}
      className={`rs-node-chip ${box ? "rs-org-box" : ""} ${target ? "rs-node-chip--over" : ""} ${shadow ? "rs-node-chip--shadow" : ""} ${pulse ? "rs-node-chip--land" : ""}`}
      onClick={() => onOpen(node.id)}
      aria-label={`${node.title}${flagged ? ", לבירור" : ""}`}
    >
      {node.title}
      {count > 0 && <span className="rs-node-count">{count}</span>}
      {flagged && (
        <span className="rs-flag" aria-hidden>
          !
        </span>
      )}
    </button>
  );
}

function AddLine({
  label,
  className = "rs-add",
  onAdd,
}: {
  label: string;
  className?: string;
  onAdd: (t: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const done = useRef(false);
  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    if (keep && tidy(draft)) onAdd(draft);
    setDraft("");
    setAdding(false);
  };
  return adding ? (
    <form
      className={`rs-add-form ${className}-form`}
      onSubmit={(e) => {
        e.preventDefault();
        finish(true);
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
          if (e.key === "Escape") finish(false);
        }}
      />
    </form>
  ) : (
    <button
      type="button"
      className={className}
      onClick={() => {
        done.current = false;
        setAdding(true);
      }}
    >
      {label}
    </button>
  );
}

function NodeSheet({
  node,
  issue,
  nodes,
  onClose,
  onMove,
  onAdd,
  onRename,
  onRemove,
}: {
  node: Node;
  issue?: string;
  nodes: Node[];
  onClose: () => void;
  onMove: (parent: string | null) => void;
  onAdd: (t: string) => void;
  onRename: (t: string) => void;
  onRemove: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(node.title);
  // The choice applies only with the button: arrow keys on a closed select fire a change
  // on every press in some browsers.
  const [target, setTarget] = useState(node.parent ?? ROOT);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Every place it may go, in tree order and indented: not under itself or anyone below it.
  const options = useMemo(() => {
    const below = descendants(nodes, node.id);
    const out: { id: string; label: string }[] = [];
    const walk = (p: string | null, depth: number) => {
      for (const n of nodes.filter((x) => x.parent === p)) {
        if (n.id === node.id || below.has(n.id)) continue;
        out.push({
          id: n.id,
          label: `${"\u00a0\u00a0".repeat(depth)}${n.title}`,
        });
        walk(n.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [nodes, node.id]);

  return (
    <div className="rs-scrim" onClick={onClose}>
      <div
        className="rs-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={node.title}
        onClick={(e) => e.stopPropagation()}
      >
        {renaming ? (
          <form
            className="rs-rename"
            onSubmit={(e) => {
              e.preventDefault();
              onRename(name);
              setRenaming(false);
            }}
          >
            <input
              autoFocus
              value={name}
              maxLength={MAX_TITLE}
              onChange={(e) => setName(e.target.value)}
              aria-label="שם חדש"
            />
            <button type="submit" className="rs-btn rs-btn--solid">
              שמירה
            </button>
          </form>
        ) : (
          <div className="rs-sheet-title">
            <span className="rs-node-chip rs-node-chip--static">
              {node.title}
            </span>
          </div>
        )}

        {issue && (
          <p className="rs-issue">
            <span className="rs-flag" aria-hidden>
              !
            </span>
            <span>{issue}</span>
          </p>
        )}

        <label className="rs-sheet-label" htmlFor="rs-parent">
          כפוף ל
        </label>
        <div className="rs-parent-row">
          <select
            id="rs-parent"
            className="rs-select"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value={ROOT}>בראש העץ</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          {target !== (node.parent ?? ROOT) && (
            <button
              type="button"
              className="rs-btn rs-btn--solid"
              onClick={() => onMove(target === ROOT ? null : target)}
            >
              העברה
            </button>
          )}
        </div>

        <div className="rs-sheet-add">
          <AddLine label="+ תפקיד מתחת" onAdd={onAdd} />
        </div>

        <div className="rs-sheet-actions">
          {!renaming && (
            <button
              type="button"
              className="rs-btn"
              onClick={() => setRenaming(true)}
            >
              שינוי שם
            </button>
          )}
          <button
            type="button"
            className="rs-btn rs-btn--danger"
            onClick={onRemove}
          >
            הסרה
          </button>
          <button
            type="button"
            className="rs-btn rs-btn--ghost"
            onClick={onClose}
          >
            סגירה
          </button>
        </div>
      </div>
    </div>
  );
}
