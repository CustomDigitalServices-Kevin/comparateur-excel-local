import { type Canonical, defaultOptions, type Options, type Reader, readers } from "./canonical";
import type { Cell, Row } from "./model";
import type { Pair, Pairing, Table } from "./table";

export type Status = "modified" | "added" | "removed" | "unchanged";

export interface Difference {
  status: Status;
  old: Row | null;
  new: Row | null;
  /** Positions of the changed columns in `Pairing.shared`. */
  changes: readonly number[];
}

/** Rows left out of the comparison: their key does not identify one row on each side. */
export interface Conflict {
  kind: "duplicate" | "empty";
  key: Cell[];
  old: Row[];
  new: Row[];
}

export interface Comparison {
  /** In the order of the new file, then the removed rows in the order of the old one. */
  differences: Difference[];
  conflicts: Conflict[];
  counts: Record<Status, number>;
  /** Number of rows left out on each side. */
  skipped: { old: number; new: number };
  changedCells: number;
}

type Key = Exclude<Canonical, null>;
type Groups = Map<Key | null, Row[]>;
const unchanged: readonly number[] = [];

function* column(rows: Row[], index: number) {
  for (const { cells } of rows) yield cells[index] ?? null;
}

interface PairReader {
  pair: Pair;
  read: [Reader, Reader];
}

function pairReaders(old: Table, next: Table, shared: Pair[], options: Options): PairReader[] {
  const cells = shared.map((pair) => ({
    old: column(old.rows, pair.old),
    new: column(next.rows, pair.new),
  }));
  const reads = readers(cells, options);
  return shared.flatMap((pair, index) => {
    const read = reads[index];
    return read ? [{ pair, read }] : [];
  });
}

/** Null when every part is empty. JSON keeps ["a","b,c"] apart from ["a,b","c"]. */
function rowKey(row: Row, parts: { index: number; read: Reader }[]): Key | null {
  const values = parts.map(({ index, read }) => read(row.cells[index] ?? null));
  if (values.length === 1) return values[0] ?? null;
  return values.every((value) => value === null) ? null : JSON.stringify(values);
}

function group(rows: Row[], parts: { index: number; read: Reader }[]): Groups {
  const groups: Groups = new Map();
  for (const row of rows) {
    const key = rowKey(row, parts);
    const known = groups.get(key);
    if (known) known.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function findConflicts(old: Groups, next: Groups, keys: Pair[]) {
  const conflicts = new Map<Key | null, Conflict>();
  for (const groups of [old, next]) {
    for (const [key, rows] of groups) {
      if ((key !== null && rows.length < 2) || conflicts.has(key)) continue;
      const before = old.get(key) ?? [];
      const after = next.get(key) ?? [];
      const cells = keys.map((pair) =>
        after[0] ? after[0].cells[pair.new] : before[0]?.cells[pair.old],
      );
      conflicts.set(key, {
        kind: key === null ? "empty" : "duplicate",
        key: cells.map((cell) => cell ?? null),
        old: before,
        new: after,
      });
    }
  }
  return conflicts;
}

function changedColumns(columns: PairReader[], old: Row, next: Row): readonly number[] {
  const changes: number[] = [];
  columns.forEach(({ pair, read }, index) => {
    const before = old.cells[pair.old] ?? null;
    const after = next.cells[pair.new] ?? null;
    if (before?.t === "n" && after?.t === "n" && before.v === after.v) return;
    if (read[0](before) !== read[1](after)) changes.push(index);
  });
  return changes.length ? changes : unchanged;
}

export function compareTables(
  old: Table,
  next: Table,
  { shared }: Pairing,
  keys: readonly number[],
  options: Options,
): Comparison {
  const columns = pairReaders(old, next, shared, options);
  const keyColumns = keys.flatMap((key) => columns[key] ?? []);
  const oldKeys = keyColumns.map(({ pair, read }) => ({ index: pair.old, read: read[0] }));
  const newKeys = keyColumns.map(({ pair, read }) => ({ index: pair.new, read: read[1] }));
  const before = group(old.rows, oldKeys);
  const after = group(next.rows, newKeys);
  const pairs = keyColumns.map(({ pair }) => pair);
  const conflicts = findConflicts(before, after, pairs);

  const differences: Difference[] = [];
  for (const [key, [row]] of after) {
    if (!row || conflicts.has(key)) continue;
    const match = before.get(key)?.[0];
    if (!match) {
      differences.push({ status: "added", old: null, new: row, changes: unchanged });
      continue;
    }
    const changes = changedColumns(columns, match, row);
    const status = changes.length ? "modified" : "unchanged";
    differences.push({ status, old: match, new: row, changes });
  }
  for (const [key, [row]] of before) {
    if (!row || conflicts.has(key) || after.has(key)) continue;
    differences.push({ status: "removed", old: row, new: null, changes: unchanged });
  }
  return summarize(differences, [...conflicts.values()]);
}

function summarize(differences: Difference[], conflicts: Conflict[]): Comparison {
  const counts = { modified: 0, added: 0, removed: 0, unchanged: 0 };
  let changedCells = 0;
  for (const { status, changes } of differences) {
    counts[status]++;
    changedCells += changes.length;
  }
  const skipped = { old: 0, new: 0 };
  for (const conflict of conflicts) {
    skipped.old += conflict.old.length;
    skipped.new += conflict.new.length;
  }
  return { differences, conflicts, counts, skipped, changedCells };
}

/** The column that pairs the most rows without any doubt. The first one wins a tie. */
export function suggestKey(old: Table, next: Table, { shared }: Pairing) {
  let best = 0;
  let highest = -1;
  // Identifiers come first in practice, so a very wide table is not read in full.
  const columns = pairReaders(old, next, shared.slice(0, 20), defaultOptions);
  columns.forEach(({ pair, read }, position) => {
    const before = group(old.rows, [{ index: pair.old, read: read[0] }]);
    const after = group(next.rows, [{ index: pair.new, read: read[1] }]);
    let score = 0;
    for (const [key, rows] of after) {
      if (key !== null && rows.length === 1 && before.get(key)?.length === 1) score++;
    }
    if (score > highest) {
      best = position;
      highest = score;
    }
  });
  return best;
}
