import type { Reader } from "./canonical";
import { kindOf } from "./formats";
import type { Cell } from "./model";

type Text = Extract<Cell, { t: "s" }>;

const currency = "(?:[€$£¥]|EUR|USD|GBP|CHF|CAD)";
const amount = new RegExp(`^(-?)\\s*(${currency})?\\s*(-?\\d[^%]*?)\\s*(${currency}|%)?$`, "u");
const signs: Record<string, string> = { "€": "EUR", $: "USD", "£": "GBP" };
const words = new Map([
  ["VRAI", true],
  ["TRUE", true],
  ["FAUX", false],
  ["FALSE", false],
]);

/** Splits "1 234,50 €" or "12 %" into its number and its unit. Null when there is no unit. */
export function splitUnit(text: string) {
  const [, minus = "", before, number = "", after] = amount.exec(text.trim()) ?? [];
  const unit = before ?? after;
  if (!unit || (before && after) || (minus && number.startsWith("-"))) return null;
  return { number: minus + number, unit };
}

/** Currency named by a number format, or null. "$-40C" is a language, not a dollar. */
function currencyOf(format = "") {
  const plain = format.replace(/\[\$-[^\]]*\]/g, "").replace(/\[\$([^\]-]*)[^\]]*\]/g, "$1");
  const found = new RegExp(currency, "u").exec(plain)?.[0];
  return found ? (signs[found] ?? found) : null;
}

function sameClock(value: number, text: string) {
  const [, h, m, s = "0"] = /^(\d{1,4}):(\d{2})(?::(\d{2}))?$/.exec(text) ?? [];
  if (h === undefined || Number(m) > 59 || Number(s) > 59) return false;
  return Math.round(value * 86_400) === Number(h) * 3600 + Number(m) * 60 + Number(s);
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
  if (kind === "time" || kind === "duration") return sameClock(cell.v, text);
  const parts = splitUnit(text);
  if (!parts || kind === "date" || kind === "datetime") return false;
  const number = readText({ t: "s", v: parts.number });
  if (typeof number !== "number") return false;
  if (parts.unit === "%") return Number((number / 100).toPrecision(15)) === readNumber(cell.v);
  const known = currencyOf(cell.z);
  const unit = signs[parts.unit] ?? parts.unit;
  return (known === null || known === unit) && number === readNumber(cell.v);
}

const readNumber = (value: number) => Number(value.toPrecision(15));
