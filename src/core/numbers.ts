// Reading of numbers written as text, taken from Docteur CSV local (src/core/numbers.ts).
export type Decimal = "comma" | "point";

// Groups of three digits share one mark. A group never starts with zero: "0,123" is a decimal.
const shapes = {
  comma: /^-?(?:\d+|[1-9]\d{0,2}(?:([ .\u00a0\u202f'])\d{3})(?:\1\d{3})*)(?:,\d+)?$/u,
  point: /^-?(?:\d+|[1-9]\d{0,2}(?:([ ,\u00a0\u202f'])\d{3})(?:\1\d{3})*)(?:\.\d+)?$/u,
};

/** Canonical digits with a point as decimal mark, or null if the text is no number. */
export function digits(text: string, decimal: Decimal) {
  // "00127" is a code, not the number 127.
  if (!shapes[decimal].test(text) || /^-?0\d/.test(text)) return null;
  return decimal === "comma"
    ? text.replace(/[ .\u00a0\u202f']/gu, "").replace(",", ".")
    : text.replace(/[ ,\u00a0\u202f']/gu, "");
}

export function significantDigits(value: string) {
  return value.replace(/[-.]/g, "").replace(/^0+/, "").replace(/0+$/, "").length;
}
