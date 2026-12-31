import type { Reader } from "./canonical";
import { kindOf, unitName, unitOf } from "./formats";
import type { Cell } from "./model";

type Text = Extract<Cell, { t: "s" }>;

const currency = "(?:[€$£¥]|EUR|USD|GBP|CHF|CAD)";
const amount = new RegExp(`^(-?)\\s*(${currency})?\\s*(-?\\d[^%]*?)\\s*(${currency}|%)?$`, "u");
const words = new Map([
  ["VRAI", true],
  ["TRUE", true],
  ["FAUX", false],
  ["FALSE", false],
]);

/** "00127" for 127 in the format 00000, null for any other cell. */
export function padded(cell: Cell) {
  if (cell?.t !== "n" || !/^0{2,}$/.test(cell.z ?? "")) return null;
  if (!Number.isInteger(cell.v) || cell.v < 0) return null;
  return String(cell.v).padStart(cell.z?.length ?? 0, "0");
}

/** Splits "1 234,50 €" or "12 %" into its number and its unit. Null when there is no unit. */
export function splitUnit(text: string) {
  const trimmed = text.trim();
  // No amount is that long, and the expression would be slow on a hostile text.
  if (trimmed.length > 60) return null;
  const [, minus = "", before, number = "", after] = amount.exec(trimmed) ?? [];
  const unit = before ?? after;
  if (!unit || (before && after) || (minus && number.startsWith("-"))) return null;
  return { number: minus + number, unit };
}

/** Splits "100 kg" for a cell whose format prints "kg". Spaces do not count. */
function splitKnown(text: string, unit: string | null) {
  if (!unit) return null;
  const tight = text.replace(/\s/gu, "");
  if (tight.endsWith(unit)) return { number: tight.slice(0, -unit.length), unit };
  return tight.startsWith(unit) ? { number: tight.slice(unit.length), unit } : null;
}

/** Seconds of "9:30", "6:00 PM" or "36:00:00", or null. */
function clock(text: string) {
  const [, h, m, s = "0", half] =
    /^(\d{1,4}):(\d{2})(?::(\d{2}))?(?:\s?([AP])M)?$/iu.exec(text) ?? [];
  if (h === undefined || Number(m) > 59 || Number(s) > 59) return null;
  if (half && (Number(h) < 1 || Number(h) > 12)) return null;
  const hours = half ? (Number(h) % 12) + (half.toUpperCase() === "P" ? 12 : 0) : Number(h);
  return hours * 3600 + Number(m) * 60 + Number(s);
}

/** True for "VRAI" and "TRUE", "7,68 €" and "€7.68", "9:01" and "09:01". */
export function isSameWriting(a: Text, b: Text, [readA, readB]: [Reader, Reader]): boolean {
  const [before, after] = [a.v.trim(), b.v.trim()];
  const word = words.get(before.toUpperCase());
  if (word !== undefined) return word === words.get(after.toUpperCase());
  const time = clock(before);
  if (time !== null) return time === clock(after);
  const [left, right] = [splitUnit(before), splitUnit(after)];
  if (!left || !right || unitName(left.unit) !== unitName(right.unit)) return false;
  const number = readA({ t: "s", v: left.number });
  return typeof number === "number" && number === readB({ t: "s", v: right.number });
}

/**
 * True when a text is what Excel writes in a CSV for this cell: an amount with its currency, a
 * percentage, a time or a logical value.
 */
export function isWritingOf(cell: Cell, { v }: Text, readText: Reader): boolean {
  const text = v.trim();
  if (cell?.t === "b") return words.get(text.toUpperCase()) === cell.v;
  if (cell?.t !== "n") return false;
  const kind = kindOf(cell.z);
  if (kind === "time" || kind === "duration") return Math.round(cell.v * 86_400) === clock(text);
  // The format 00000 of a postal code writes 1000 as 01000.
  const code = padded(cell);
  if (code !== null) return code === text;
  const unit = unitOf(cell.z);
  // Accounting formats write -5 as (5) and 0 as a dash.
  const [, negative] = /^\((.+)\)$/.exec(text) ?? [];
  const known = splitKnown(negative ?? text, unit);
  if (known?.number === "-") return cell.v === 0;
  const parts = known ?? splitUnit(negative ?? text);
  if (!parts || kind === "date" || kind === "datetime") return false;
  const read = readText({ t: "s", v: parts.number });
  if (typeof read !== "number") return false;
  const number = negative === undefined ? read : -read;
  // A format can print the sign % as a plain text: the number is then written as it is.
  if (parts.unit === "%" && unit !== "%")
    return Number((number / 100).toPrecision(15)) === readNumber(cell.v);
  return (unit === null || unit === unitName(parts.unit)) && number === readNumber(cell.v);
}

const readNumber = (value: number) => Number(value.toPrecision(15));
