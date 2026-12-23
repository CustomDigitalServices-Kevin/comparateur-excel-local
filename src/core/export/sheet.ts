import { limits } from "../limits";
import type { Cell } from "../model";
import { columnLetter } from "../table";
import { escapeXml, type Fill, type Styles } from "./styles";

export interface OutputCell {
  cell: Cell;
  fill?: Fill;
  bold?: boolean;
}

export interface Sheet {
  name: string;
  /** Column widths, in characters. */
  widths: number[];
  /** Freeze the first row and add filter buttons to it. */
  filter: boolean;
  rows: () => Iterable<OutputCell[]>;
}

const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const errors = /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|GETTING_DATA)$/;

/**
 * A text is written as a string, so Excel never runs it. The quote prefix also keeps it a text
 * when the user edits the cell: a formula stays inert, and a code keeps its zeros.
 */
export function needsQuote(text: string) {
  return /^[=+\-@＝＋－＠\t\r\n\d]/u.test(text);
}

const mark = " [...]";
export const isTooLong = (cell: Cell) => cell?.t === "s" && cell.v.length > limits.characters;

/** Excel refuses a cell above 32,767 characters: the end is cut and marked. */
function shorten(text: string) {
  if (text.length <= limits.characters) return text;
  // Never keep half of a character written as a surrogate pair.
  return text.slice(0, limits.characters - mark.length).replace(/[\ud800-\udbff]$/, "") + mark;
}

/** XML refuses control characters: the format writes them as _xHHHH_. */
function encodeText(text: string) {
  const safe = text
    .replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_")
    // eslint-disable-next-line no-control-regex -- these characters are the ones to encode
    .replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, (char) => {
      return "_x" + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0") + "_";
    });
  return escapeXml(safe);
}

function cellXml({ cell, fill = "none", bold = false }: OutputCell, ref: string, styles: Styles) {
  const open = (type: string, format?: string, quote = false) => {
    const id = styles.id({ fill, bold, format, quote });
    return `<c r="${ref}"${id ? ` s="${String(id)}"` : ""}${type}`;
  };
  if (!cell) return fill === "none" ? "" : open("/>");
  if (cell.t === "n" && Number.isFinite(cell.v)) {
    return `${open("", cell.z)}><v>${String(cell.v)}</v></c>`;
  }
  if (cell.t === "b") return `${open(' t="b"')}><v>${cell.v ? "1" : "0"}</v></c>`;
  if (cell.t === "e" && errors.test(cell.v)) return `${open(' t="e"')}><v>${cell.v}</v></c>`;
  const text = shorten(String(cell.v));
  const start = open(' t="inlineStr"', undefined, needsQuote(text));
  return `${start}><is><t xml:space="preserve">${encodeText(text)}</t></is></c>`;
}

export function* sheetXml(sheet: Sheet, styles: Styles): Generator<string> {
  const pane =
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '<selection pane="bottomLeft"/>';
  const columns = sheet.widths.map((width, index) => {
    const n = String(index + 1);
    return `<col min="${n}" max="${n}" width="${String(width)}" customWidth="1"/>`;
  });
  let text =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${main}">` +
    `<sheetViews><sheetView workbookViewId="0">${sheet.filter ? pane : ""}</sheetView></sheetViews>` +
    `<cols>${columns.join("")}</cols><sheetData>`;
  const letters = sheet.widths.map((_, index) => columnLetter(index));
  let r = 0;
  for (const cells of sheet.rows()) {
    const line = String(++r);
    text += `<row r="${line}">`;
    cells.forEach((cell, c) => (text += cellXml(cell, (letters[c] ?? "") + line, styles)));
    text += "</row>";
    if (text.length < 262_144) continue;
    yield text;
    text = "";
  }
  text += "</sheetData>";
  if (sheet.filter) text += `<autoFilter ref="A1:${letters.at(-1) ?? "A"}${String(r)}"/>`;
  yield text + "</worksheet>";
}
