import { isDated, toSerial } from "./formats";
import { limits } from "./limits";
import type { Cell } from "./model";
import { splitUnit } from "./typed";
import { type Decimal, digits, significantDigits } from "./numbers";

export interface Options {
  ignoreCase: boolean;
  trim: boolean;
  /** Read the numbers and the dates stored as text. */
  readText: boolean;
  /** Reading of "1,234" when its column proves nothing. Null keeps it as text. */
  decimal: Decimal | null;
  /** Reading of "02/01/2026" when its column proves nothing. Null keeps it as text. */
  order: Order | null;
}

export const defaultOptions: Options = {
  ignoreCase: false,
  trim: true,
  readText: true,
  decimal: null,
  order: null,
};

/** Two cells hold the same value when their canonical values are strictly equal. */
export type Canonical = string | number | boolean | null;
export type Reader = (cell: Cell) => Canonical;

export type Order = "DMY" | "MDY";
interface Notation {
  decimal: Decimal | null;
  order: Order | null;
}

/** What the texts of one side of a column prove, and a text that can be read in two ways. */
interface Evidence {
  decimals: Set<Decimal>;
  orders: Set<Order>;
  number: string | null;
  date: string | null;
}

/** Texts with two readings that nothing in their column settles. */
export interface Unsure {
  number: string | null;
  date: string | null;
}

const clock = "(?:[ T](\\d{1,2}):(\\d{2})(?::(\\d{2}(?:\\.\\d+)?))?(?: ?([AaPp])[Mm])?)?$";
const iso = new RegExp("^(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})" + clock);
const local = new RegExp("^(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|(?<=/)\\d{2})" + clock);

/** Excel keeps 15 digits, so 0.1 + 0.2 and 0.3 are the same number. */
function round(value: number) {
  if (Number.isSafeInteger(value)) return value === 0 ? 0 : value;
  return Number(value.toPrecision(limits.precision));
}

/** A date never equals a plain number: 45000 is not March 15, 2023 unless its cell is a date. */
const dated = (value: number) =>
  // Programs do not write the same last digits for one instant: a millisecond settles it.
  "\u0001" + String(Math.round(value * 86_400_000) / 86_400_000);
export const isDate = (value: string) => value.startsWith("\u0001");

function serial(y: string, m: string, d: string, h = "0", min = "0", s = "0", half = "") {
  const [year, month, date] = [Number(y), Number(m), Number(d)];
  if (half && (Number(h) < 1 || Number(h) > 12)) return null;
  const hours = half ? (Number(h) % 12) + (half.toUpperCase() === "P" ? 12 : 0) : Number(h);
  const [minutes, seconds] = [Number(min), Number(s)];
  if (year < 1900 || hours > 23 || minutes > 59 || seconds >= 60) return null;
  const time = Date.UTC(year, month - 1, date);
  const back = new Date(time);
  if (back.getUTCMonth() !== month - 1 || back.getUTCDate() !== date) return null;
  return dated(toSerial(time) + (hours * 3600 + minutes * 60 + seconds) / 86_400);
}

function readDate(text: string, order: Order | null) {
  const standard = iso.exec(text);
  if (standard) {
    const [, y = "", m = "", d = "", ...time] = standard;
    return serial(y, m, d, ...time);
  }
  const match = local.exec(text);
  if (!match) return null;
  const [, a = "", , b = "", short = "", ...time] = match;
  // Excel reads the years 00 to 29 after 2000.
  const y = short.length === 4 ? short : (short < "30" ? "20" : "19") + short;
  // 05/05/2026 reads the same way in both orders.
  if (Number(a) !== Number(b) && !order) return null;
  return order === "MDY" ? serial(y, a, b, ...time) : serial(y, b, a, ...time);
}

/** "1,234" is 1.234 in French and 1234 in English: only the rest of its column can tell. */
const isAmbiguous = (comma: string | null, point: string | null) =>
  comma !== null && point !== null && comma !== point;

function readNumber(text: string, decimal: Decimal | null) {
  const comma = digits(text, "comma");
  const point = digits(text, "point");
  const value = isAmbiguous(comma, point)
    ? decimal === null
      ? null
      : digits(text, decimal)
    : (comma ?? point);
  if (value === null || significantDigits(value) > limits.precision) return null;
  const number = Number(value);
  // Beyond what a number can hold, two different texts would become the same value.
  if (!Number.isFinite(number) || (number === 0 && significantDigits(value) > 0)) return null;
  return round(number);
}

function gather(cells: Iterable<Cell>): Evidence {
  const evidence: Evidence = {
    decimals: new Set(),
    orders: new Set(),
    number: null,
    date: null,
  };
  for (const cell of cells) {
    if (cell?.t !== "s") continue;
    // The number of "1 234,50 €" proves a notation too.
    const text = /^\s*-?\d/.test(cell.v)
      ? (splitUnit(cell.v)?.number ?? cell.v.trim())
      : splitUnit(cell.v)?.number;
    if (!text) continue;
    const comma = digits(text, "comma");
    const point = digits(text, "point");
    if (comma !== null && point === null) evidence.decimals.add("comma");
    if (point !== null && comma === null) evidence.decimals.add("point");
    if (isAmbiguous(comma, point)) evidence.number ??= text;
    const date = local.exec(text);
    if (date && Math.max(Number(date[1]), Number(date[3])) <= 12 && date[1] !== date[3]) {
      evidence.date ??= text;
    }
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
 * One notation per side, proven by the texts of the column on that side and by nothing else:
 * another column or the other file would only be a guess, able to hide a real change. When one
 * side needs a proof it does not have, the user's choice applies, or the uncertain texts of both
 * sides stay texts.
 */
function resolve<T>(sides: [Set<T>, Set<T>], needed: [boolean, boolean], choice: T | null) {
  const [old, next] = [only(sides[0]), only(sides[1])];
  const lacks = (needed[0] && old === null) || (needed[1] && next === null);
  const notations: [T | null, T | null] =
    lacks && choice === null ? [null, null] : [old ?? choice, next ?? choice];
  return { lacks, notations };
}

/** "12.10" and "1 234" are not the plain writing of a number, "12.1" and "1234,5" are. */
const isPlain = (text: string, value: Canonical) => text.replace(",", ".") === String(value);

/** An exact reader keeps every number that is not written plainly as text. */
function reader(options: Options, notation: Notation, exact = false): Reader {
  return (cell) => {
    if (!cell) return null;
    if (cell.t === "n") return isDated(cell.z) ? dated(cell.v) : round(cell.v);
    if (cell.t === "b") return cell.v;
    const text = options.trim ? cell.v.trim() : cell.v;
    if (!text) return null;
    if (options.readText && cell.t === "s" && /^-?\d/.test(text)) {
      const value = readNumber(text, notation.decimal);
      if (value !== null && (!exact || isPlain(text, value))) return value;
      const date = value === null ? readDate(text, notation.order) : null;
      if (date !== null) return date;
    }
    // A composed and a decomposed accent look the same, so do both line endings.
    const plain = text.normalize("NFC").replaceAll("\r\n", "\n");
    return options.ignoreCase ? plain.toLowerCase() : plain;
  };
}

export interface CellPair {
  old: Iterable<Cell>;
  new: Iterable<Cell>;
}

/** Readers of a pair of columns, one for each side. */
export interface PairReaders {
  read: [Reader, Reader];
  exact: [Reader, Reader];
  /** Texts as they are written, once the space and case options are applied. */
  written: Reader;
  unsure: Unsure;
}

export function readersOf(pair: CellPair, options: Options): PairReaders {
  const none: Notation = { decimal: null, order: null };
  const written = reader({ ...options, readText: false }, none);
  if (!options.readText) {
    const both: [Reader, Reader] = [written, written];
    return { read: both, exact: both, written, unsure: { number: null, date: null } };
  }
  const [old, next] = [gather(pair.old), gather(pair.new)];
  const decimals = resolve(
    [old.decimals, next.decimals],
    [old.number !== null, next.number !== null],
    options.decimal,
  );
  const orders = resolve(
    [old.orders, next.orders],
    [old.date !== null, next.date !== null],
    options.order,
  );
  const side = (index: 0 | 1, exact: boolean) =>
    reader(options, { decimal: decimals.notations[index], order: orders.notations[index] }, exact);
  return {
    read: [side(0, false), side(1, false)],
    exact: [side(0, true), side(1, true)],
    written,
    unsure: {
      number: decimals.lacks ? (old.number ?? next.number) : null,
      date: orders.lacks ? (old.date ?? next.date) : null,
    },
  };
}
