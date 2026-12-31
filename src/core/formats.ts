import type { Cell } from "./model";

export type Kind = "date" | "datetime" | "time" | "duration" | "percent" | "number";

const day = 86_400_000;
const cache = new Map<string, Kind>();

/** Keep the letters that carry a meaning: no quoted text, escape, color or condition. */
function tokens(format: string) {
  const first = format.replace(/"[^"]*"|\\.|_.|\*./g, "").split(";")[0] ?? "";
  return first.replace(/\[(?![hms]+\])[^\]]*\]/gi, "").toLowerCase();
}

function classify(format: string): Kind {
  const text = tokens(format);
  if (text === "general") return "number";
  const clock = /[hs]|\[m+\]/.test(text);
  if (/[yd]/.test(text) || (!clock && text.includes("m"))) return clock ? "datetime" : "date";
  if (clock) return /\[[hms]+\]/.test(text) ? "duration" : "time";
  return text.includes("%") ? "percent" : "number";
}

export function kindOf(format: string | undefined): Kind {
  if (!format) return "number";
  const known = cache.get(format);
  if (known) return known;
  const kind = classify(format);
  // A hostile workbook must not grow this table without end.
  if (cache.size > 5000) cache.clear();
  cache.set(format, kind);
  return kind;
}

const units = new Map<string, string | null>();
const names: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" };

/** One name for "EUR" and "€". */
export const unitName = (unit: string) => names[unit.toUpperCase()] ?? unit;

function findUnit(format: string) {
  const plain = format.replace(/\[\$([^\]-]*)[^\]]*\]/g, '"$1"').replace(/_.|\*.|\[[^\]]*\]/g, "");
  let text = "";
  // Quoted and escaped characters are printed as they are: a semicolon there ends nothing.
  for (const [part, quoted, escaped] of plain.matchAll(/"([^"]*)"|\\(.)|[^"\\]/g)) {
    if (part === ";") break;
    text += quoted ?? escaped ?? part.replace(/[0#?.,/%@+Ee-]/, "");
  }
  const unit = text.replace(/[\s()'-]/gu, "");
  return unit && !/^general$/i.test(format) ? unitName(unit) : null;
}

/** Currency or unit that a number format prints beside the number, or null. */
export function unitOf(format: string | undefined) {
  if (!format || !["number", "percent"].includes(kindOf(format))) return null;
  let unit = units.get(format);
  if (unit === undefined) {
    if (units.size > 5000) units.clear();
    unit = findUnit(format);
    units.set(format, unit);
  }
  return unit;
}

export const isDated = (format: string | undefined) =>
  ["date", "datetime"].includes(kindOf(format));

/** Serial number in the 1900 calendar, which holds a day that never existed: February 29, 1900. */
export function toSerial(time: number) {
  const serial = time / day + 25_568;
  return serial >= 60 ? serial + 1 : serial;
}

/** UTC milliseconds of a serial number, or null outside the calendar. */
export function fromSerial(serial: number) {
  if (serial < 0 || serial >= 2_958_466 || Math.floor(serial) === 60) return null;
  return Math.round((serial - (serial >= 61 ? 25_569 : 25_568)) * day);
}

/** Days between the two Excel calendars. */
const shift1904 = 1462;

/** A date of the 1904 calendar gets its 1900 number. A time or a duration has no calendar. */
export function numberCell(value: number, format: string | undefined, date1904: boolean): Cell {
  const kind = kindOf(format);
  const dated = kind === "date" || kind === "datetime";
  const v = date1904 && dated ? value + shift1904 : value;
  return format && format !== "General" ? { t: "n", v, z: format } : { t: "n", v };
}
