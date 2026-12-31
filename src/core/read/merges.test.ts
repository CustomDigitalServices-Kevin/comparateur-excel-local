import { expect, test } from "vitest";
import * as XLSX from "xlsx";
import { values } from "../../test/files";
import type { Row } from "../model";
import { buildTable } from "../table";
import { readFile } from "./index";
import { fillMerges } from "./merges";

const range = (ref: string) => XLSX.utils.decode_range(ref);

for (const bookType of ["xlsx", "biff8"] as const) {
  test("repeats a merged value on the rows it covers, " + bookType, async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Prices"],
      [],
      ["Ref", "Amounts", null, "Family"],
      [null, "Net", "Gross", null],
      ["A", 1, 2, "Screws"],
      ["B", 3, 4],
      ["C", 5, 6, "Glues"],
    ]);
    sheet["!merges"] = ["A1:D2", "A3:A4", "B3:C3", "D3:D4", "D5:D6", "D7:D9"].map(range);
    const book = XLSX.utils.book_new(sheet, "Data");
    const data = XLSX.write(book, { type: "array", bookType }) as ArrayBuffer;
    const grid = (await readFile(data)).grid();
    expect(grid.merged).toBe(3);
    expect(values(grid).slice(-5)).toEqual([
      ["Ref", "Amounts", null, "Family"],
      ["Ref", "Net", "Gross", "Family"],
      ["A", 1, 2, "Screws"],
      ["B", 3, 4, "Screws"],
      ["C", 5, 6, "Glues"],
    ]);
    // A header on two rows is read by its second row, now complete.
    const table = buildTable(grid);
    expect([table.headerLine, table.unnamed]).toEqual([4, []]);
  });
}

test("refuses a forged list of merged ranges", () => {
  const rows = Array.from({ length: 60_000 }, (_, i): Row => ({
    line: i + 1,
    cells: [{ t: "n", v: i }],
  }));
  const merges = Array.from({ length: 5_000 }, () => range("A1:A60000"));
  expect(() => fillMerges(rows, 0, merges)).toThrow("cells");
  expect(fillMerges([], 0, merges)).toBe(0);
});
