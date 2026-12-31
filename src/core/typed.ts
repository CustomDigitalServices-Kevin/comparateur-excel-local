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

/** Splits "100 kg" for a cell whose format prints "kg". */
function splitKnown(text: string, unit: string | null) {
  if (!unit) return null;
  if (text.endsWith(unit)) return { number: text.slice(0, -unit.length).trim(), unit };
  return text.startsWith(unit) ? { number: text.slice(unit.length).trim(), unit } : null;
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
  const unit = unitOf(cell.z);
  const parts = splitKnown(text, unit) ?? splitUnit(text);
  if (!parts || kind === "date" || kind === "datetime") return false;
  const number = readText({ t: "s", v: parts.number });
  if (typeof number !== "number") return false;
  if (parts.unit === "%") return Number((number / 100).toPrecision(15)) === readNumber(cell.v);
  return (unit === null || unit === unitName(parts.unit)) && number === readNumber(cell.v);
}

const readNumber = (value: number) => Number(value.toPrecision(15));
