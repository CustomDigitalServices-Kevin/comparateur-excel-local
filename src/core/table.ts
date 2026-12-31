import { fromSerial, kindOf, unitOf } from "./formats";
import { type Cell, CompareError, type Grid, type Row } from "./model";

export interface Column {
  name: string;
  /** Position in the cells of a row. */
  index: number;
}

export interface Table {
  headerLine: number;
  columns: Column[];
  /** Rows below the header, without the blank ones. */
  rows: Row[];
  blankRows: number;
  /** Rows above the header, titles included, without the blank ones. They are not compared. */
  above: Row[];
  /** Letters of the columns that hold values below an empty header. They are not compared. */
  unnamed: string[];
  /** Header names found several times. The next ones get a number. */
  repeated: string[];
}

export interface Pair {
  name: string;
  old: number;
  new: number;
}

export interface Pairing {
  shared: Pair[];
  /** Columns paired although their names are not written the same way: old name, new name. */
  renamed: [string, string][];
  removed: Column[];
  added: Column[];
}

export function columnLetter(index: number) {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

function headerText(cell: Cell | undefined) {
  if (!cell) return "";
  if (cell.t === "n" && ["date", "datetime"].includes(kindOf(cell.z))) {
    const time = fromSerial(cell.v);
    if (time !== null) {
      const [day = "", clock = ""] = new Date(time).toISOString().split(/[T.]/);
      return Number.isInteger(cell.v) ? day : day + " " + clock;
    }
  }
  const unit = cell.t === "n" ? unitOf(cell.z) : null;
  // A file without headers: the unit of its first row is part of the name.
  if (cell.t === "n" && unit && unit !== "%") return String(cell.v) + " " + unit;
  return String(cell.v).normalize("NFC").replace(/\s+/g, " ").trim();
}

const filled = (row: Row) => row.cells.filter((cell) => cell !== null && cell.v !== "").length;

const holdsNumber = (row: Row) =>
  row.cells.some(
    (cell) => cell && (cell.t === "n" || /^[-\d.,/:\s]*\d[-\d.,/:\s]*$/.test(String(cell.v))),
  );

/** A year, a month or a date, as in the header of a budget. */
function isPeriod(cell: Cell) {
  if (cell?.t === "n") {
    if (["date", "datetime"].includes(kindOf(cell.z))) return true;
    return Number.isInteger(cell.v) && cell.v >= 1950 && cell.v <= 2100;
  }
  return cell?.t === "s" && /^\s*(\d{1,2}[-/.]){0,2}(19[5-9]|20\d)\d\s*$/.test(cell.v);
}

/** True when every number of the row is a period, while the rows below hold something else. */
function namesPeriods(row: Row, below: Row[]) {
  const columns = row.cells.flatMap((cell, index) =>
    cell && holdsNumber({ line: 0, cells: [cell] }) ? [index] : [],
  );
  return (
    columns.length > 0 &&
    columns.every((index) => isPeriod(row.cells[index] ?? null)) &&
    columns.some((index) => below.some(({ cells }) => cells[index] && !isPeriod(cells[index])))
  );
}

/** True when a row holds the same kind of values as the ones below: repeated, or "A00" and "A01". */
function looksLikeData(row: Row, below: Row[]) {
  if (namesPeriods(row, below)) return false;
  const shape = (cell: Cell) => String(cell?.v ?? "").replace(/\d/g, "0");
  return (
    holdsNumber(row) ||
    row.cells.some((cell, index) => {
      if (!cell) return false;
      const others = below.flatMap(({ cells }) => cells[index] ?? []);
      const coded = /\d/.test(String(cell.v));
      return others.some((other) => other.v === cell.v || (coded && shape(other) === shape(cell)));
    })
  );
}

/**
 * Number of filled cells of most rows, wide rows counting more than narrow ones. A remark beside
 * one row does not make a table wider.
 */
function usualWidth(rows: Row[]) {
  const weights = new Map<number, number>();
  for (const row of rows) {
    const width = filled(row);
    weights.set(width, (weights.get(width) ?? 0) + width ** 2);
  }
  const [[width] = [0]] = [...weights].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  return width;
}

/**
 * The first row that is nearly as wide as the usual ones: titles are narrower. When that row looks
 * like the data below it, the header may just miss a few names: go up to the nearest row that is
 * at least half as wide, as long as the row at hand looks like data.
 */
export function guessHeader(rows: Row[]) {
  const first = rows.filter(filled).slice(0, 20);
  const width = usualWidth(first);
  const least = width <= 2 ? 1 : Math.max(2, width / 2);
  let index = first.findIndex((row) => filled(row) >= width * 0.8);
  for (;;) {
    const found = first[index];
    const wide = first.slice(0, Math.max(0, index)).map((row) => filled(row) >= least);
    const above = wide.lastIndexOf(true);
    if (!found || above < 0 || !looksLikeData(found, first.slice(index + 1))) break;
    index = above;
  }
  return first[index]?.line ?? 1;
}

function uniqueName(name: string, used: Set<string>) {
  let unique = name;
  for (let n = 2; used.has(unique.toLowerCase()); n++) unique = `${name} (${String(n)})`;
  used.add(unique.toLowerCase());
  return unique;
}

export function buildTable(grid: Grid, headerLine = guessHeader(grid.rows)): Table {
  const start = grid.rows.findIndex((row) => row.line === headerLine);
  const header = grid.rows[start];
  if (!header || !filled(header)) throw new CompareError("header", [String(headerLine)]);
  const below = grid.rows.slice(start + 1);
  const rows = below.filter(filled);
  const table: Table = {
    headerLine,
    columns: [],
    rows,
    blankRows: below.length - rows.length,
    above: grid.rows.slice(0, start).filter(filled),
    unnamed: [],
    repeated: [],
  };
  const used = new Set<string>();
  for (let index = 0; index < grid.width; index++) {
    const text = headerText(header.cells[index]);
    if (!text) {
      const holds = rows.some(({ cells }) => cells[index] != null);
      if (holds) table.unnamed.push(columnLetter(grid.firstColumn + index));
      continue;
    }
    const name = uniqueName(text, used);
    if (name !== text) table.repeated.push(text);
    table.columns.push({ name, index });
  }
  return table;
}

/** "Réf." and "REF", or "Prix_HT" and "Prix HT". Signs such as € or % are kept. */
const loose = (name: string) =>
  name
    .normalize("NFD")
    .replace(/(^|\s)-(?=\d)/g, "$1−")
    // "1.5" and "15" are two names: a mark between two digits counts.
    .replace(/\p{M}|(?<!\d)[\s._:*'’-]+|[\s._:*'’-]+(?!\d)/gu, "")
    .toLowerCase();

/** Pairs the columns left alone when their names only differ by an accent or a punctuation mark. */
function pairLoosely(pairing: Pairing): Pairing {
  const { shared, removed, added } = pairing;
  const single = (columns: Column[], name: string) => {
    const [found, other] = columns.filter((column) => loose(column.name) === name);
    return name && !other ? found : undefined;
  };
  for (const column of added) {
    const name = loose(column.name);
    const match = single(removed, name);
    if (!match || single(added, name) !== column) continue;
    shared.push({ name: column.name, old: match.index, new: column.index });
    removed.splice(removed.indexOf(match), 1);
  }
  const paired = new Set(shared.map((pair) => pair.new));
  return {
    renamed: [],
    shared: shared.sort((a, b) => a.new - b.new),
    removed,
    added: added.filter(({ index }) => !paired.has(index)),
  };
}

/** Pair the columns by header name, whatever their order, case, accents or punctuation. */
export function pairColumns(old: Table, next: Table): Pairing {
  const names = new Map(old.columns.map((column) => [column.name.toLowerCase(), column]));
  const pairing: Pairing = { shared: [], renamed: [], removed: [], added: [] };
  for (const column of next.columns) {
    const key = column.name.toLowerCase();
    const match = names.get(key);
    if (match) pairing.shared.push({ name: column.name, old: match.index, new: column.index });
    else pairing.added.push(column);
    names.delete(key);
  }
  pairing.removed = [...names.values()];
  const paired = pairLoosely(pairing);
  const before = new Map(old.columns.map(({ index, name }) => [index, name]));
  paired.renamed = paired.shared.flatMap((pair): [string, string][] => {
    const name = before.get(pair.old) ?? pair.name;
    return name === pair.name ? [] : [[name, pair.name]];
  });
  return paired;
}
