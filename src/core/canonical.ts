import { toSerial } from "./formats";
import { limits } from "./limits";
import type { Cell } from "./model";
import { type Decimal, digits, significantDigits } from "./numbers";

export interface Options {
  ignoreCase: boolean;
  trim: boolean;
  /** Read the numbers and the dates stored as text. */
  readText: boolean;
}

export const defaultOptions: Options = { ignoreCase: false, trim: true, readText: true };

/** Two cells hold the same value when their canonical values are strictly equal. */
export type Canonical = string | number | boolean | null;
export type Reader = (cell: Cell) => Canonical;

type Order = "DMY" | "MDY";
interface Notation {
  decimal: Decimal | null;
  order: Order | null;
}

/** Notations that at least one text of a column proves. */
interface Evidence {
  decimals: Set<Decimal>;
  orders: Set<Order>;
}

const clock = "(?:[ T](\\d{1,2}):(\\d{2})(?::(\\d{2}(?:\\.\\d+)?))?)?$";
const iso = new RegExp("^(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})" + clock);
const local = new RegExp("^(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4})" + clock);

/** Excel keeps 15 digits, so 0.1 + 0.2 and 0.3 are the same number. */
function round(value: number) {
  if (Number.isSafeInteger(value)) return value === 0 ? 0 : value;
  return Number(value.toPrecision(limits.precision));
}

function serial(y: string, m: string, d: string, h = "0", min = "0", s = "0") {
  const [year, month, date] = [Number(y), Number(m), Number(d)];
  const [hours, minutes, seconds] = [Number(h), Number(min), Number(s)];
  if (year < 1900 || hours > 23 || minutes > 59 || seconds >= 60) return null;
  const time = Date.UTC(year, month - 1, date);
  const back = new Date(time);
  if (back.getUTCMonth() !== month - 1 || back.getUTCDate() !== date) return null;
  return round(toSerial(time) + (hours * 3600 + minutes * 60 + seconds) / 86_400);
}

function readDate(text: string, order: Order | null) {
  const standard = iso.exec(text);
  if (standard) {
    const [, y = "", m = "", d = "", ...time] = standard;
    return serial(y, m, d, ...time);
  }
  const match = local.exec(text);
  if (!match) return null;
  const [, a = "", , b = "", y = "", ...time] = match;
  // 05/05/2026 reads the same way in both orders.
  if (Number(a) !== Number(b) && !order) return null;
  return order === "MDY" ? serial(y, a, b, ...time) : serial(y, b, a, ...time);
}

function readNumber(text: string, decimal: Decimal | null) {
  const comma = digits(text, "comma");
  const point = digits(text, "point");
  // "1,234" is 1.234 in French and 1234 in English: only the rest of the column can tell.
  const ambiguous = comma !== null && point !== null && comma !== point;
  const value = ambiguous ? (decimal === null ? null : digits(text, decimal)) : (comma ?? point);
  if (value === null || significantDigits(value) > limits.precision) return null;
  return round(Number(value));
}

function gather(cells: Iterable<Cell>): Evidence {
  const evidence: Evidence = { decimals: new Set(), orders: new Set() };
  for (const cell of cells) {
    if (cell?.t !== "s" || !/^\s*-?\d/.test(cell.v)) continue;
    const text = cell.v.trim();
    const comma = digits(text, "comma");
    const point = digits(text, "point");
    if (comma !== null && point === null) evidence.decimals.add("comma");
    if (point !== null && comma === null) evidence.decimals.add("point");
    const date = local.exec(text);
    if (date && Number(date[1]) > 12) evidence.orders.add("DMY");
    if (date && Number(date[3]) > 12) evidence.orders.add("MDY");
  }
  return evidence;
}

/** The only notation that is proven, or null. */
function only<T>(proofs: Set<T>): T | null {
  const [first = null] = proofs;
  return proofs.size === 1 ? first : null;
}

/**
 * One notation per side: the one its column proves, else its file, else the other side. When a
 * column contradicts itself, or a file while no column proves anything, neither side is trusted:
 * an uncertain text then stays text on both sides.
 */
function resolve<T>(columns: [Set<T>, Set<T>], files: [Set<T>, Set<T>]): [T | null, T | null] {
  const proofs = columns.some(({ size }) => size) ? columns : files;
  if (proofs.some(({ size }) => size > 1)) return [null, null];
  const old = only(columns[0]) ?? only(files[0]);
  const next = only(columns[1]) ?? only(files[1]);
  return [old ?? next, next ?? old];
}

function reader(options: Options, notation: Notation): Reader {
  return (cell) => {
    if (!cell) return null;
    if (cell.t === "n") return round(cell.v);
    if (cell.t === "b") return cell.v;
    const text = options.trim ? cell.v.trim() : cell.v;
    if (!text) return null;
    if (options.readText && cell.t === "s" && /^-?\d/.test(text)) {
      const value = readNumber(text, notation.decimal) ?? readDate(text, notation.order);
      if (value !== null) return value;
    }
    // A composed and a decomposed accent look the same, so do both line endings.
    const plain = text.normalize("NFC").replaceAll("\r\n", "\n");
    return options.ignoreCase ? plain.toLowerCase() : plain;
  };
}

function merge(list: Evidence[]): Evidence {
  return {
    decimals: new Set(list.flatMap(({ decimals }) => [...decimals])),
    orders: new Set(list.flatMap(({ orders }) => [...orders])),
  };
}

export interface CellPair {
  old: Iterable<Cell>;
  new: Iterable<Cell>;
}

/** Readers of each pair of columns, one for each side. */
export function readers(pairs: CellPair[], options: Options): [Reader, Reader][] {
  if (!options.readText) {
    const plain = reader(options, { decimal: null, order: null });
    return pairs.map(() => [plain, plain]);
  }
  const proofs = pairs.map((pair) => ({ old: gather(pair.old), new: gather(pair.new) }));
  const old = merge(proofs.map((proof) => proof.old));
  const next = merge(proofs.map((proof) => proof.new));
  return proofs.map((proof) => {
    const decimals = resolve(
      [proof.old.decimals, proof.new.decimals],
      [old.decimals, next.decimals],
    );
    const orders = resolve([proof.old.orders, proof.new.orders], [old.orders, next.orders]);
    return [
      reader(options, { decimal: decimals[0], order: orders[0] }),
      reader(options, { decimal: decimals[1], order: orders[1] }),
    ];
  });
}
