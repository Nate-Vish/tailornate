// The change log kept inside each saved board and tree. Every save is compared with the
// state saved before it, and what changed is appended with the time, so a role's whole
// story (what it was, every change, what it is now) can be read back even after it was
// deleted or renamed. A change undone before the next save (about 2 seconds) leaves nothing.

export type Change = {
  id: string;
  kind:
    | "added"
    | "restored"
    | "removed"
    | "moved"
    | "renamed"
    | "placed"
    | "unplaced"
    | "confirmed"
    | "unconfirmed";
  title: string;
  from?: string;
  to?: string;
  // In the tree, the boxes above it, by id, since two boxes can share a title.
  fromId?: string | null;
  toId?: string | null;
};
export type LogEntry = { at: string; changes: Change[] };
export type Log = { fromStart: boolean; trimmed: boolean; entries: LogEntry[] };

// The log stays well under the store's size limits; the oldest entries go first.
const MAX_CHANGES = 1500;

type BoardItem = {
  id: string;
  title: string;
  column: string;
  mine?: boolean;
  ok?: boolean;
};
type TreeNode = { id: string; title: string; parent: string | null };

const everSeen = (log: Log | null) =>
  new Set((log?.entries ?? []).flatMap((e) => e.changes.map((c) => c.id)));

// Board: presence, plan, name, whether the person placed it, whether they confirmed it exists.
// `exact` is false when the earlier state did not keep the placed and confirmed marks.
export function diffBoard(
  before: BoardItem[],
  after: BoardItem[],
  label: (column: string) => string,
  known: Set<string>,
  exact: boolean,
): Change[] {
  const was = new Map(before.map((i) => [i.id, i]));
  const now = new Set(after.map((i) => i.id));
  const out: Change[] = [];
  for (const a of after) {
    const b = was.get(a.id);
    if (!b) {
      out.push({
        id: a.id,
        kind: known.has(a.id) ? "restored" : "added",
        title: a.title,
        to: label(a.column),
      });
      continue;
    }
    if (b.title !== a.title)
      out.push({
        id: a.id,
        kind: "renamed",
        title: a.title,
        from: b.title,
        to: a.title,
      });
    if (b.column !== a.column)
      out.push({
        id: a.id,
        kind: "moved",
        title: a.title,
        from: label(b.column),
        to: label(a.column),
      });
    if (exact && !!b.mine !== !!a.mine)
      out.push({
        id: a.id,
        kind: a.mine ? "placed" : "unplaced",
        title: a.title,
      });
    if (exact && !!b.ok !== !!a.ok)
      out.push({
        id: a.id,
        kind: a.ok ? "confirmed" : "unconfirmed",
        title: a.title,
      });
  }
  for (const b of before)
    if (!now.has(b.id))
      out.push({
        id: b.id,
        kind: "removed",
        title: b.title,
        from: label(b.column),
      });
  return out;
}

// Tree: presence, place (the box above it, by its title at the time), name.
export function diffTree(
  before: TreeNode[],
  after: TreeNode[],
  top: string,
  known: Set<string>,
): Change[] {
  const was = new Map(before.map((n) => [n.id, n]));
  const now = new Map(after.map((n) => [n.id, n]));
  const under = (id: string | null, list: Map<string, TreeNode>) =>
    id ? (list.get(id)?.title ?? top) : top;
  const out: Change[] = [];
  for (const a of after) {
    const b = was.get(a.id);
    if (!b) {
      out.push({
        id: a.id,
        kind: known.has(a.id) ? "restored" : "added",
        title: a.title,
        to: under(a.parent, now),
      });
      continue;
    }
    if (b.title !== a.title)
      out.push({
        id: a.id,
        kind: "renamed",
        title: a.title,
        from: b.title,
        to: a.title,
      });
    if (b.parent !== a.parent)
      out.push({
        id: a.id,
        kind: "moved",
        title: a.title,
        from: under(b.parent, was),
        to: under(a.parent, now),
        fromId: b.parent,
        toId: a.parent,
      });
  }
  for (const b of before)
    if (!now.has(b.id))
      out.push({
        id: b.id,
        kind: "removed",
        title: b.title,
        from: under(b.parent, was),
      });
  return out;
}

export function seenIds(log: Log | null, base: Iterable<string>) {
  const s = everSeen(log);
  for (const id of base) s.add(id);
  return s;
}

export function appendLog(
  prev: Log | null,
  changes: Change[],
  now: Date,
  fromStart: boolean,
): Log {
  const log: Log = prev
    ? { ...prev, entries: [...prev.entries] }
    : { fromStart, trimmed: false, entries: [] };
  if (changes.length) log.entries.push({ at: now.toISOString(), changes });
  let total = log.entries.reduce((n, e) => n + e.changes.length, 0);
  while (total > MAX_CHANGES && log.entries.length > 1) {
    total -= log.entries.shift()!.changes.length;
    log.trimmed = true;
  }
  return log;
}

// A stored log, checked field by field; anything malformed counts as no log.
export function readLog(raw: unknown): Log | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.entries)) return null;
  const entries: LogEntry[] = [];
  for (const e of r.entries) {
    if (!e || typeof e !== "object") return null;
    const { at, changes } = e as Record<string, unknown>;
    if (typeof at !== "string" || !Array.isArray(changes)) return null;
    if (
      !changes.every(
        (c) =>
          c &&
          typeof c === "object" &&
          typeof c.id === "string" &&
          typeof c.kind === "string" &&
          typeof c.title === "string",
      )
    )
      return null;
    entries.push({ at, changes: changes as Change[] });
  }
  return {
    fromStart: r.fromStart === true,
    trimmed: r.trimmed === true,
    entries,
  };
}

const BOARD_WORDS: Record<Change["kind"], (c: Change) => string> = {
  added: (c) => `נוסף אל ״${c.to}״`,
  restored: (c) => `הוחזר אל ״${c.to}״`,
  removed: (c) => `הוסר, היה ב״${c.from}״`,
  moved: (c) => `הועבר מ״${c.from}״ אל ״${c.to}״`,
  renamed: (c) => `שם שונה מ״${c.from}״ ל״${c.to}״`,
  placed: () => "סומן שהמקום נבדק",
  unplaced: () => "בוטל הסימון שהמקום נבדק",
  confirmed: () => "אושר שהתפקיד קיים",
  unconfirmed: () => "בוטל האישור שהתפקיד קיים",
};
const TREE_WORDS: Record<Change["kind"], (c: Change) => string> = {
  ...BOARD_WORDS,
  added: (c) => `נוסף מתחת ל״${c.to}״`,
  restored: (c) => `הוחזר מתחת ל״${c.to}״`,
  removed: (c) => `הוסר, היה מתחת ל״${c.from}״`,
  moved: (c) => `הועבר מתחת ל״${c.from}״ אל מתחת ל״${c.to}״`,
};

// The log as text, one block per role that ever changed: how it started, every change
// with its time, how it is now.
export function logText(
  log: Log,
  kind: "board" | "tree",
  start: (id: string) => string,
  current: (id: string) => string,
): string[] {
  const israel = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    dateStyle: "short",
    timeStyle: "medium",
  });
  const words = kind === "tree" ? TREE_WORDS : BOARD_WORDS;
  const byId = new Map<string, { title: string; lines: string[] }>();
  for (const e of log.entries) {
    const when = israel.format(new Date(e.at));
    for (const c of e.changes) {
      const r = byId.get(c.id) ?? { title: c.title, lines: [] };
      r.title = c.title;
      r.lines.push(`    ${when}: ${words[c.kind]?.(c) ?? c.kind}`);
      byId.set(c.id, r);
    }
  }
  const lines: string[] = [];
  if (!log.fromStart && !log.trimmed && log.entries.length) {
    lines.push(
      `  הרישום התחיל ב־${israel.format(new Date(log.entries[0].at))}. מה שהשתנה לפני כן מופיע רק בהשוואה למצב ההתחלתי.`,
      "",
    );
  }
  if (log.trimmed)
    lines.push(
      "  השינויים הישנים ביותר נמחקו מהרישום כדי שלא יגדל בלי סוף.",
      "",
    );
  if (!byId.size) lines.push("  אין עדיין שינויים.");
  for (const [id, r] of byId) {
    lines.push(`  - ${r.title}`);
    lines.push(`    בהתחלה: ${start(id)}`);
    lines.push(...r.lines);
    lines.push(`    עכשיו: ${current(id)}`, "");
  }
  return lines;
}
