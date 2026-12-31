import {
  type Canonical,
  defaultOptions,
  type Options,
  type PairReaders,
  type Reader,
  readersOf,
  type Unsure,
} from "./canonical";
import { isDated, kindOf, unitOf } from "./formats";
import type { Cell, Row } from "./model";
import type { Pair, Pairing, Table } from "./table";
import { isSameWriting, isWritingOf, padded } from "./typed";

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
  /** Equal values that are not written the same way: 1.1 and 1.10. */
  rewritten: Alike;
  /** Equal values stored under two types: number, date or time, text. */
  retyped: Alike;
  unsure: Unsure;
}

/** Cells that count as unchanged although they differ, with the first one. */
export interface Alike {
  count: number;
  example: { column: string; old: Cell; new: Cell } | null;
}

type Key = Exclude<Canonical, null>;
type Groups = Map<Key | null, Row[]>;
const unchanged: readonly number[] = [];

function* column(rows: Row[], index: number) {
  for (const { cells } of rows) yield cells[index] ?? null;
}

export interface ColumnReaders extends PairReaders {
  pair: Pair;
}

export function columnReaders(
  old: Table,
  next: Table,
  shared: Pair[],
  options: Options,
): ColumnReaders[] {
  return shared.map((pair) => ({
    pair,
    ...readersOf({ old: column(old.rows, pair.old), new: column(next.rows, pair.new) }, options),
  }));
}

/**
 * Readers of a key column. "12.1" and "12.10" are one number but two references: when reading the
 * numbers merges keys that are written differently in one file, such texts stay texts. 127 shown as
 * 00127 is read as it is shown when the text 00127 is there too, in one file or the other.
 */
export function keyReaders(old: Table, next: Table, readers: ColumnReaders) {
  const { pair } = readers;
  const texts = new Set<string>();
  for (const cells of [column(old.rows, pair.old), column(next.rows, pair.new)]) {
    for (const cell of cells) if (cell?.t === "s") texts.add(cell.v.trim());
  }
  const shown =
    (reader: Reader): Reader =>
    (cell) => {
      const code = padded(cell);
      const isText = code !== null && code.startsWith("0") && texts.has(code);
      return reader(isText ? { t: "s", v: code } : cell);
    };
  const asShown = ([a, b]: readonly [Reader, Reader]): [Reader, Reader] => [shown(a), shown(b)];
  const [read, exact] = [asShown(readers.read), asShown(readers.exact)];
  const merges = (rows: Row[], index: number, side: 0 | 1) => {
    const [values, texts] = [new Set<Canonical>(), new Set<Canonical>()];
    for (const cell of column(rows, index)) {
      values.add(read[side](cell));
      texts.add(exact[side](cell));
    }
    return values.size < texts.size;
  };
  return merges(old.rows, pair.old, 0) || merges(next.rows, pair.new, 1) ? exact : read;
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

const isTimed = (format: string | undefined) => !["number", "percent"].includes(kindOf(format));

const alike = (): Alike => ({ count: 0, example: null });

function note(list: Alike, name: string, old: Cell, next: Cell) {
  list.count++;
  list.example ??= { column: name, old, new: next };
}

/** Compares two rows and keeps track of the equal values that are written differently. */
class RowComparer {
  readonly rewritten = alike();
  readonly retyped = alike();
  constructor(
    private readonly columns: ColumnReaders[],
    private readonly readText: boolean,
  ) {}

  /** A value against the text that Excel writes for it, or two such texts. */
  private sameUnit({ read }: ColumnReaders, before: Cell, after: Cell) {
    if (!this.readText) return false;
    if (before?.t === "s" && after?.t === "s") return isSameWriting(before, after, read);
    if (after?.t === "s") return isWritingOf(before, after, read[1]);
    return before?.t === "s" && isWritingOf(after, before, read[0]);
  }

  private differs(column: ColumnReaders, before: Cell, after: Cell) {
    const { pair, read, written } = column;
    if (before === after) return false;
    if (before?.t === "n" && after?.t === "n") {
      const units = [unitOf(before.z), unitOf(after.z)];
      if (units[0] && units[1] && units[0] !== units[1]) return true;
      if (isDated(before.z) && isDated(after.z)) return read[0](before) !== read[1](after);
      if (read[0]({ t: "n", v: before.v }) !== read[1]({ t: "n", v: after.v })) return true;
      if (isTimed(before.z) !== isTimed(after.z)) note(this.retyped, pair.name, before, after);
      return false;
    }
    if (read[0](before) !== read[1](after) && !this.sameUnit(column, before, after)) return true;
    if (!before || !after) return false;
    if (before.t !== after.t) note(this.retyped, pair.name, before, after);
    else if (before.v !== after.v && written(before) !== written(after)) {
      note(this.rewritten, pair.name, before, after);
    }
    return false;
  }

  changes(old: Row, next: Row): readonly number[] {
    const changes: number[] = [];
    this.columns.forEach((column, index) => {
      const before = old.cells[column.pair.old] ?? null;
      const after = next.cells[column.pair.new] ?? null;
      if (this.differs(column, before, after)) changes.push(index);
    });
    return changes.length ? changes : unchanged;
  }
}

/**
 * True when the rows left above both headers hold the same values at the same places. A number
 * written as text by a CSV is the same value, "1.1" and "1.10" are not. Doubtful numbers and dates
 * are read as the user chose.
 */
export function sameAbove(old: Table, next: Table, { decimal, order }: Options = defaultOptions) {
  const options = { ...defaultOptions, decimal, order };
  if (old.above.length !== next.above.length) return false;
  const width = [...old.above, ...next.above].reduce(
    (most, { cells }) => Math.max(most, cells.length),
    0,
  );
  const shared = Array.from({ length: width }, (_, i) => ({ name: "", old: i, new: i }));
  const rows = [
    { ...old, rows: old.above },
    { ...next, rows: next.above },
  ] as const;
  const comparer = new RowComparer(columnReaders(...rows, shared, options), true);
  const same = old.above.every((row, index) => {
    const other = next.above[index];
    return other !== undefined && !comparer.changes(row, other).length;
  });
  return same && comparer.rewritten.count === 0;
}

function firstUnsure(columns: ColumnReaders[]): Unsure {
  const number = columns.find(({ unsure }) => unsure.number !== null)?.unsure.number ?? null;
  return { number, date: columns.find(({ unsure }) => unsure.date !== null)?.unsure.date ?? null };
}

export function compareTables(
  old: Table,
  next: Table,
  { shared }: Pairing,
  keys: readonly number[],
  options: Options,
): Comparison {
  const columns = columnReaders(old, next, shared, options);
  const keyColumns = keys.flatMap((key) => columns[key] ?? []);
  const parts = keyColumns.map((column) => ({
    pair: column.pair,
    read: keyReaders(old, next, column),
  }));
  const before = group(
    old.rows,
    parts.map(({ pair, read }) => ({ index: pair.old, read: read[0] })),
  );
  const after = group(
    next.rows,
    parts.map(({ pair, read }) => ({ index: pair.new, read: read[1] })),
  );
  const pairs = keyColumns.map(({ pair }) => pair);
  const conflicts = findConflicts(before, after, pairs);

  const comparer = new RowComparer(columns, options.readText);
  const differences: Difference[] = [];
  for (const [key, [row]] of after) {
    if (!row || conflicts.has(key)) continue;
    const match = before.get(key)?.[0];
    if (!match) {
      differences.push({ status: "added", old: null, new: row, changes: unchanged });
      continue;
    }
    const changes = comparer.changes(match, row);
    const status = changes.length ? "modified" : "unchanged";
    differences.push({ status, old: match, new: row, changes });
  }
  for (const [key, [row]] of before) {
    if (!row || conflicts.has(key) || after.has(key)) continue;
    differences.push({ status: "removed", old: row, new: null, changes: unchanged });
  }
  return {
    ...summarize(differences, [...conflicts.values()]),
    rewritten: comparer.rewritten,
    retyped: comparer.retyped,
    unsure: firstUnsure(columns),
  };
}

function summarize(differences: Difference[], conflicts: Conflict[]) {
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
