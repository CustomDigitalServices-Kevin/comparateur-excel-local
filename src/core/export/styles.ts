import { kindOf } from "../formats";

/** The structure below was copied from a workbook saved by Excel, see docs/sources.md. */
export const fills = {
  none: "",
  header: "FF123143",
  added: "FFC6EFCE",
  removed: "FFFFC7CE",
  old: "FFFCE4D6",
  new: "FFFFEB9C",
  skipped: "FFD9D9D9",
} as const;
export type Fill = keyof typeof fills;

export interface Style {
  fill: Fill;
  bold?: boolean;
  /** Number format of the source cell. */
  format?: string | undefined;
  /** Keep a text as text when the user edits the cell. */
  quote?: boolean;
}

const fillNames = Object.keys(fills);
const builtIn = new Map([
  ["General", 0],
  ["0", 1],
  ["0.00", 2],
  ["#,##0", 3],
  ["#,##0.00", 4],
  ["0%", 9],
  ["0.00%", 10],
]);
/** 14, 22, 21 and 46 follow the regional settings of the reader. */
const regional = { date: 14, datetime: 22, time: 21, duration: 46 } as const;
const firstCustom = 164;
/** Far above any real workbook, far below the limits of Excel. */
const maximumCustom = 200;

export function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Only the plain number formats are copied. A malformed one would make Excel repair the file. */
const safeFormat = /^(?:[#0?,. %()_;€$£+-]|\\[ -]|"[^"\\]{0,20}"|\[\$[€$£A-Z]{0,3}-?[\dA-F]*\])+$/;

export class Styles {
  private readonly ids = new Map<string, number>();
  private readonly xfs: string[] = [];
  private readonly formats = new Map<string, number>();

  constructor() {
    this.id({ fill: "none" });
  }

  private formatId(format: string | undefined) {
    if (!format) return 0;
    const known = builtIn.get(format) ?? this.formats.get(format);
    if (known !== undefined) return known;
    const kind = kindOf(format);
    if (kind in regional) return regional[kind as keyof typeof regional];
    if (this.formats.size >= maximumCustom || !safeFormat.test(format)) {
      return kind === "percent" ? 10 : 0;
    }
    const id = firstCustom + this.formats.size;
    this.formats.set(format, id);
    return id;
  }

  id({ fill, bold = false, format, quote = false }: Style) {
    const key = [fill, bold, format ?? "", quote].join("|");
    const known = this.ids.get(key);
    if (known !== undefined) return known;
    const fillId = fill === "none" ? 0 : fillNames.indexOf(fill) + 1;
    const font = fill === "header" ? 2 : bold ? 1 : 0;
    const xf =
      `<xf numFmtId="${String(this.formatId(format))}" fontId="${String(font)}"` +
      ` fillId="${String(fillId)}" borderId="0" xfId="0"${quote ? ' quotePrefix="1"' : ""}` +
      ' applyNumberFormat="1" applyFont="1" applyFill="1"/>';
    const id = this.xfs.push(xf) - 1;
    this.ids.set(key, id);
    return id;
  }

  xml() {
    const formats = [...this.formats].map(
      ([code, id]) => `<numFmt numFmtId="${String(id)}" formatCode="${escapeXml(code)}"/>`,
    );
    const solid = fillNames.slice(1).map((name) => {
      const rgb = fills[name as Fill];
      return `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
    });
    const font = (before: string, color: string) =>
      `<font>${before}<sz val="11"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;
    return [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      formats.length
        ? `<numFmts count="${String(formats.length)}">${formats.join("")}</numFmts>`
        : "",
      '<fonts count="3">',
      font("", "FF000000") + font("<b/>", "FF000000") + font("<b/>", "FFFFFFFF"),
      "</fonts>",
      // Excel reserves the first two fills.
      `<fills count="${String(solid.length + 2)}"><fill><patternFill patternType="none"/></fill>`,
      '<fill><patternFill patternType="gray125"/></fill>',
      ...solid,
      '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
      `<cellXfs count="${String(this.xfs.length)}">${this.xfs.join("")}</cellXfs>`,
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
      "</styleSheet>",
    ].join("");
  }
}
