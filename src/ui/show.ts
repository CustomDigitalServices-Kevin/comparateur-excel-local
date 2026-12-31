import { fromSerial, kindOf, unitOf } from "../core/formats";
import type { Cell } from "../core/model";
import { padded } from "../core/typed";
import type { Language } from "../i18n/language";

function clock(value: number, elapsed: boolean) {
  const total = Math.round(Math.abs(value) * 86_400);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const seconds = total % 60;
  const text = `${pad(elapsed ? hours : hours % 24)}:${pad(Math.floor(total / 60) % 60)}`;
  return (value < 0 ? "-" : "") + text + (seconds ? ":" + pad(seconds) : "");
}

function numberText(value: number, format: string | undefined, language: Language) {
  const code = padded({ t: "n", v: value, ...(format === undefined ? {} : { z: format }) });
  if (code !== null) return code;
  const locale = language === "fr" ? "fr-FR" : "en-US";
  const kind = kindOf(format);
  if (kind === "time" || kind === "duration") return clock(value, kind === "duration");
  if (kind === "date" || kind === "datetime") {
    const time = fromSerial(value);
    if (time !== null) {
      const date = new Date(time).toLocaleDateString(locale, {
        timeZone: "UTC",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      return kind === "date" && Number.isInteger(value)
        ? date
        : date + " " + clock(value % 1, false);
    }
  }
  const text = value.toLocaleString(locale, {
    maximumSignificantDigits: 15,
    ...(kind === "percent" ? { style: "percent" } : {}),
  });
  const unit = unitOf(format);
  // "$12.90" in English, "12,90 $" in French.
  if (language === "en" && unit && /^\p{Sc}$/u.test(unit)) {
    return text.replace(/^-?/, (sign) => sign + unit);
  }
  return unit ? text + "\u00a0" + unit : text;
}

/** Text of a cell for a reader, or an empty string. */
export function show(cell: Cell, language: Language) {
  if (!cell) return "";
  if (cell.t === "n") return numberText(cell.v, cell.z, language);
  if (cell.t === "b") {
    if (language === "fr") return cell.v ? "VRAI" : "FAUX";
    return cell.v ? "TRUE" : "FALSE";
  }
  return cell.v;
}

const hidden = /[\p{Cf}\p{Cc}\p{Z}]/gu;

/** True when two texts only differ by spaces or characters that nobody can see. */
export function looksLike(a: string, b: string) {
  return a.replace(hidden, "") === b.replace(hidden, "");
}

/** Shows spaces as a sign, and the other invisible characters by their Unicode number. */
export function reveal(text: string) {
  return text.replace(hidden, (char) => {
    if (char === " ") return "␣";
    const code = char.codePointAt(0) ?? 0;
    return "[U+" + code.toString(16).toUpperCase().padStart(4, "0") + "]";
  });
}
