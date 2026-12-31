import { limits } from "../limits";
import { CompareError } from "../model";
import type { Book, Cell, Encoding, Row, Separator } from "../model";

const separators: Separator[] = [";", ",", "\t", "|"];

function bomEncoding([first, second, third]: Uint8Array): Encoding | undefined {
  if (first === 0xff && second === 0xfe) return "utf-16le";
  if (first === 0xfe && second === 0xff) return "utf-16be";
  if (first === 0xef && second === 0xbb && third === 0xbf) return "utf-8";
  return undefined;
}

/** Western text in UTF-16 holds one zero byte per character, always on the same side. */
function guessUtf16(bytes: Uint8Array): Encoding | undefined {
  let even = 0;
  let odd = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 0) continue;
    if (i % 2) odd++;
    else even++;
  }
  const dominant = Math.max(odd, even);
  if (dominant >= 2 && dominant > bytes.length / 8 && dominant >= 4 * Math.min(odd, even)) {
    return odd > even ? "utf-16le" : "utf-16be";
  }
  return undefined;
}

function decode(data: ArrayBuffer): { text: string; encoding: Encoding } {
  const bytes = new Uint8Array(data);
  const encoding = bomEncoding(bytes) ?? guessUtf16(bytes) ?? "utf-8";
  try {
    return { text: new TextDecoder(encoding, { fatal: true }).decode(data), encoding };
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    if (encoding !== "utf-8") throw new CompareError("corrupt", [], error);
    // Excel for Windows saves its plain "CSV" format in the Western code page.
    return { text: new TextDecoder("windows-1252").decode(data), encoding: "windows-1252" };
  }
}

function malformed(text: string, index: number, skipped: number): never {
  let line = skipped + 1;
  let start = 0;
  for (let i = 0; i < index; i++) {
    if (text[i] !== "\r" && text[i] !== "\n") continue;
    if (text[i] === "\r" && text[i + 1] === "\n") i++;
    start = i + 1;
    line++;
  }
  if (text[index] === "\0") {
    throw new CompareError("unsupported");
  }
  const excerpt = text.slice(Math.max(start, index - 60), index + 60).split(/[\r\n]/)[0] ?? "";
  throw new CompareError("quotes", [String(line), excerpt]);
}

// Prefer separators present on many records with a consistent field count.
// This keeps decimal commas and quoted separators from dominating the vote.
function score(text: string, separator: Separator) {
  let quoted = false;
  let count = 0;
  let records = 0;
  let present = 0;
  let mode = 0;
  const frequencies = new Map<number, number>();
  for (let i = 0; i <= text.length && records < 50; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === separator) count++;
    if (ch === "\n" || ch === "\r" || i === text.length) {
      if (count) {
        const frequency = (frequencies.get(count) ?? 0) + 1;
        frequencies.set(count, frequency);
        mode = Math.max(mode, frequency);
        present++;
      }
      records++;
      count = 0;
      if (ch === "\r" && text[i + 1] === "\n") i++;
    }
  }
  return mode * 2 + present;
}

// On a tie the comma comes last: it is the separator most often found inside values
// (decimal commas), while a semicolon, a tab or a pipe rarely is.
const preference: Separator[] = [";", "\t", "|", ","];

function guess(text: string) {
  const sample = text.slice(0, 65536);
  return preference.reduce((best, candidate) =>
    score(sample, candidate) > score(sample, best) ? candidate : best,
  );
}

function field(
  text: string,
  start: number,
  separator: Separator,
  skipped: number,
): [string, number] {
  const quoted = text[start] === '"';
  let i = quoted ? start + 1 : start;
  while (i < text.length) {
    const ch = text[i];
    if (quoted && ch === '"') {
      if (text[i + 1] !== '"') return [text.slice(start + 1, i).replaceAll('""', '"'), i + 1];
      i++;
    } else if (!quoted && (ch === separator || ch === "\n" || ch === "\r")) {
      break;
    }
    i++;
  }
  if (quoted) malformed(text, start, skipped);
  return [text.slice(start, i), i];
}

function parse(text: string, separator: Separator, skipped: number) {
  const rows: Row[] = [];
  let width = 0;
  let i = 0;
  while (i < text.length) {
    const cells: Cell[] = [];
    for (;;) {
      const [value, end] = field(text, i, separator, skipped);
      cells.push(value ? { t: "s", v: value } : null);
      if (cells.length > limits.columns) {
        throw new CompareError("dimensions", [String(cells.length), String(rows.length + 1)]);
      }
      i = end + 1;
      if (text[end] === separator) continue;
      if (text[end] === "\r" && text[i] === "\n") i++;
      if (end < text.length && text[end] !== "\r" && text[end] !== "\n") {
        malformed(text, end, skipped);
      }
      break;
    }
    width = Math.max(width, cells.length);
    rows.push({ cells, line: rows.length + 1 });
    if (width * rows.length > limits.cells) {
      throw new CompareError("cells", [String(width * rows.length)]);
    }
    if (rows.length > limits.rows) {
      throw new CompareError("dimensions", [String(width), String(rows.length)]);
    }
  }
  if (!rows.some((row) => row.cells.some(Boolean))) throw new CompareError("empty");
  for (const { cells } of rows) while (cells.length < width) cells.push(null);
  return { rows, width };
}

function readRecords(content: string, skipped: number, explicit?: Separator) {
  const preferred = explicit ?? guess(content);
  try {
    return { ...parse(content, preferred, skipped), separator: preferred };
  } catch (error) {
    if (explicit || !(error instanceof CompareError) || error.code !== "quotes") throw error;
    for (const candidate of preference) {
      if (candidate === preferred || !content.includes(candidate)) continue;
      try {
        const table = parse(content, candidate, skipped);
        if (table.width > 1) return { ...table, separator: candidate };
      } catch (retry) {
        if (!(retry instanceof CompareError) || retry.code !== "quotes") throw retry;
      }
    }
    throw error;
  }
}

export function readText(data: ArrayBuffer): Book {
  const { text, encoding } = decode(data);
  // A binary file decodes as Western text, but no text holds these characters.
  // eslint-disable-next-line no-control-regex
  if (encoding === "windows-1252" && /[\x01-\x08\x0e-\x1a]/.test(text)) {
    throw new CompareError("unsupported");
  }
  const nul = text.indexOf("\0");
  if (nul >= 0) malformed(text, nul, 0);
  const marker = /^sep=([;,\t|])(?:\r\n|\n|\r|$)/i.exec(text);
  const content = text.slice(marker?.[0].length ?? 0);
  const explicit = separators.find((s) => s === marker?.[1]);
  const table = readRecords(content, marker ? 1 : 0, explicit);
  return {
    sheets: [],
    first: null,
    grid: () => ({ ...table, encoding, firstColumn: 0, missingFormulas: 0 }),
  };
}
