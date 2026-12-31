import * as XLSX from "xlsx";
import { numberCell } from "../formats";
import { limits } from "../limits";
import { type Book, type Cell, CompareError, type Grid, type Row } from "../model";
import { inspectArchive } from "./archive";
import { splitCharacters } from "./characters";
import { fillMerges } from "./merges";
import { firstVisible, scanWorksheet, worksheetFiles } from "./worksheet";

type Cache = ReturnType<typeof scanWorksheet>;

// Codes documented for TempErr12 (docs/sources.md). The last one comes from SheetJS.
const errors = new Map([
  [0x00, "#NULL!"],
  [0x07, "#DIV/0!"],
  [0x0f, "#VALUE!"],
  [0x17, "#REF!"],
  [0x1d, "#NAME?"],
  [0x24, "#NUM!"],
  [0x2a, "#N/A"],
  [0x2b, "#GETTING_DATA"],
]);

function value(cell: XLSX.CellObject, date1904: boolean, text = cell.v): Cell {
  if (cell.t === "e") {
    const known = typeof text === "string" ? text : errors.get(Number(text));
    return { t: "e", v: known ?? "#ERR" };
  }
  if (typeof cell.v === "number") {
    const format = cell.z === undefined ? undefined : String(cell.z).slice(0, 255);
    return numberCell(cell.v, format, date1904);
  }
  if (typeof cell.v === "boolean") return { t: "b", v: cell.v };
  return typeof text === "string" && text ? { t: "s", v: text } : null;
}

function parse(data: ArrayBuffer, options: XLSX.ParsingOptions) {
  try {
    return XLSX.read(data, {
      type: "array",
      cellNF: true,
      cellDates: false,
      dense: true,
      cellText: false,
      cellHTML: false,
      // Some programs declare a range smaller than their data.
      nodim: true,
      ...options,
    });
  } catch (error) {
    if (error instanceof RangeError || /memory|allocation/i.test(String(error))) {
      throw new CompareError("memory", [], error);
    }
    throw new CompareError(/password/i.test(String(error)) ? "encrypted" : "corrupt", [], error);
  }
}

function is1904(book: XLSX.WorkBook) {
  return book.Workbook?.WBProps?.date1904 ?? false;
}

function xlsxGrid(book: XLSX.WorkBook, name: string, cache: Cache): Grid {
  const data = book.Sheets[name]?.["!data"];
  if (!data) throw new CompareError("corrupt");
  if (!cache.range) throw new CompareError("emptySheet");
  const { s, e } = cache.range;
  const date1904 = is1904(book);
  const rows: Row[] = [];
  const named = cache.missing.size || cache.empty.size || cache.strings.size;
  let actual = 0;
  for (let r = s.r; r <= e.r; r++) {
    const cells: Cell[] = [];
    for (let c = s.c; c <= e.c; c++) {
      const cell = data[r]?.[c];
      if (!cell || (cell.t === "z" && !cell.f)) {
        cells.push(null);
        continue;
      }
      const ref = named || cell.t === "e" ? XLSX.utils.encode_cell({ r, c }) : "";
      if (cache.missing.has(ref) || cache.empty.has(ref) || cell.v == null) {
        // An error unknown to SheetJS keeps its text in the scan.
        const error = cache.errors.get(ref);
        if (error) actual++;
        cells.push(error ? { t: "e", v: error } : null);
        continue;
      }
      actual++;
      const text = cell.t === "e" ? cache.errors.get(ref) : cache.strings.get(ref);
      cells.push(value(cell, date1904, text ?? cell.v));
    }
    rows.push({ line: r + 1, cells });
  }
  // A cell that the parser dropped would look like a change made by the user.
  if (actual !== cache.expected) {
    throw new CompareError("corrupt", [String(cache.expected) + " / " + String(actual)]);
  }
  return {
    firstColumn: s.c,
    rows,
    width: e.c - s.c + 1,
    missingFormulas: cache.missing.size,
    merged: fillMerges(rows, s.c, book.Sheets[name]?.["!merges"]),
  };
}

export async function readXlsx(input: ArrayBuffer): Promise<Book> {
  const entries = await inspectArchive(input);
  const data = splitCharacters(input, entries);
  const sheets = parse(data, { bookSheets: true }).SheetNames;
  const files = worksheetFiles(entries, sheets);
  const first = firstVisible(entries, sheets);
  return {
    sheets,
    first,
    grid(sheet = first ?? "") {
      const xml = files.get(sheet);
      if (!xml) throw new CompareError("sheet");
      const cache = scanWorksheet(xml);
      return xlsxGrid(parse(data, { sheets: sheet }), sheet, cache);
    },
  };
}

function xlsGrid(book: XLSX.WorkBook, name: string): Grid {
  const sheet = book.Sheets[name];
  const data = sheet?.["!data"];
  if (!sheet || !data) throw new CompareError("sheet");
  if (!sheet["!ref"]) throw new CompareError("emptySheet");
  const { s, e } = XLSX.utils.decode_range(sheet["!ref"]);
  const width = e.c - s.c + 1;
  const count = width * (e.r - s.r + 1);
  if (count > limits.cells) throw new CompareError("cells", [String(count)]);
  const date1904 = is1904(book);
  const rows: Row[] = [];
  let filled = false;
  for (let r = s.r; r <= e.r; r++) {
    const cells = Array.from({ length: width }, (_, i): Cell => {
      const cell = data[r]?.[s.c + i];
      return cell && cell.t !== "z" ? value(cell, date1904) : null;
    });
    filled ||= cells.some(Boolean);
    rows.push({ line: r + 1, cells });
  }
  if (!filled) throw new CompareError("emptySheet");
  const merged = fillMerges(rows, s.c, sheet["!merges"]);
  return { firstColumn: s.c, rows, width, missingFormulas: 0, merged };
}

/** Excel 97-2003 workbook. The binary format always stores the result of a formula. */
export function readXls(data: ArrayBuffer): Book {
  const { SheetNames: sheets } = parse(data, { bookSheets: true });
  const [first] = sheets;
  if (first === undefined) throw new CompareError("corrupt");
  return {
    sheets,
    first,
    grid(sheet = first) {
      if (!sheets.includes(sheet)) throw new CompareError("sheet");
      return xlsGrid(parse(data, { sheets: sheet }), sheet);
    },
  };
}
