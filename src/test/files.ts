import * as XLSX from "xlsx";
import { type Entry, zip } from "../core/export/zip";
import type { Cell, Grid } from "../core/model";
import { inspectArchive } from "../core/read/archive";

export const bytes = (text: string) => Uint8Array.from(new TextEncoder().encode(text)).buffer;

type Values = (string | number | boolean | null | XLSX.CellObject)[][];

export function sheetFile(
  sheets: Record<string, Values>,
  bookType: XLSX.BookType = "xlsx",
  date1904 = false,
) {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  }
  if (date1904) book.Workbook = { WBProps: { date1904 } };
  return XLSX.write(book, { type: "array", bookType, bookSST: true }) as ArrayBuffer;
}

/** Replace parts of a workbook, to build XML that a normal program would not write. */
export async function repack(data: ArrayBuffer, change: (parts: Map<string, string>) => void) {
  const parts = new Map<string, string>();
  for (const [name, content] of await inspectArchive(data)) {
    parts.set(name, new TextDecoder().decode(content));
  }
  change(parts);
  const entries = [...parts].map(([name, text]): Entry => ({ name, content: () => [text] }));
  return (await zip(entries, "")).arrayBuffer();
}

export const rowsXml = (rows: string) =>
  '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
  rows +
  "</sheetData></worksheet>";

export const values = (grid: Grid) =>
  grid.rows.map(({ cells }) => cells.map((cell: Cell) => cell?.v ?? null));
