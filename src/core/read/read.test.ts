import { expect, it, test, vi } from "vitest";
import * as XLSX from "xlsx";
import { bytes, repack, rowsXml, sheetFile, values } from "../../test/files";
import { limits } from "../limits";
import { readFile } from "./index";
import { scanWorksheet, worksheetFiles } from "./worksheet";

// Keep SheetJS behavior but make the parser replaceable.
vi.mock("xlsx", async (importOriginal) => {
  const actual = await importOriginal<typeof XLSX>();
  return { ...actual, read: vi.fn(actual.read) };
});

const xml = (text: string) => new TextEncoder().encode(text);
const sheet1 = "xl/worksheets/sheet1.xml";
const workbook = (rows: string) =>
  repack(sheetFile({ Clients: [["x"]] }), (parts) => parts.set(sheet1, rowsXml(rows)));

for (const type of ["xlsx", "biff8"] as const) {
  test("reads the chosen sheet, its types and its real row numbers, " + type, async () => {
    const data = sheetFile(
      {
        First: [["a"]],
        Prices: [[null], ["Ref", "Price", "Stock"], [null], ["00127", 12.5, true]],
      },
      type,
    );
    const book = await readFile(data);
    expect(book.sheets).toEqual(["First", "Prices"]);
    expect(values(book.grid())).toEqual([["a"]]);
    const grid = book.grid("Prices");
    // A leading blank row may be kept: only the numbers of the others matter.
    expect(grid.rows.slice(-3).map(({ line }) => line)).toEqual([2, 3, 4]);
    expect(values(grid).at(-1)).toEqual(["00127", 12.5, true]);
    expect(() => book.grid("Missing")).toThrow("sheet");
  });

  test("gives the same date to the 1900 and 1904 calendars, " + type, async () => {
    // December 25, 2025 is 46016 in the 1900 calendar and 46016 - 1462 = 44554 in the other one.
    // A price and a time keep their value.
    const row = [
      { t: "n" as const, v: 44554, z: "yyyy-mm-dd" },
      { t: "n" as const, v: 100 },
      { t: "n" as const, v: 0.5, z: "h:mm" },
    ];
    const book = await readFile(sheetFile({ Data: [row] }, type, true));
    expect(values(book.grid())).toEqual([[46016, 100, 0.5]]);
  });

  test("reads cell errors by their text, " + type, async () => {
    const book = await readFile(sheetFile({ Data: [[{ t: "e", v: 42 }, 1]] }, type));
    expect(book.grid().rows[0]?.cells[0]).toEqual({ t: "e", v: "#N/A" });
  });

  test("names an empty sheet, " + type, async () => {
    const book = await readFile(sheetFile({ Data: [[1]], Void: [] }, type));
    expect(() => book.grid("Void")).toThrow("emptySheet");
  });
}

test("counts the formulas saved without a result instead of reading them as zero", async () => {
  const row = '<row r="1"><c r="A1"><v>42</v></c><c r="B1"><f>1+1</f></c></row>';
  const grid = (await readFile(await workbook(row))).grid();
  expect(grid.missingFormulas).toBe(1);
  expect(values(grid)).toEqual([[42, null]]);
});

test("keeps an empty formula result, an escaped text and an error unknown to SheetJS", async () => {
  const row =
    '<row r="1"><c r="A1" t="str"><f>A2</f><v></v></c>' +
    '<c r="B1" t="str"><f>A3</f><v>_x005F_x0041_ &#233;&amp;lt;</v></c>' +
    '<c r="C1" t="e"><f>A4</f><v>#SPILL!</v></c></row>';
  const grid = (await readFile(await workbook(row))).grid();
  expect(grid.missingFormulas).toBe(0);
  expect(values(grid)).toEqual([["_x0041_ é&lt;", "#SPILL!"]]);
});

test("reads the cells outside a wrong declared dimension", async () => {
  const data = await repack(sheetFile({ Data: [["x"]] }), (parts) => {
    const rows = rowsXml(
      '<row r="1"><c r="A1"><v>1</v></c></row><row r="5"><c r="C5"><v>2</v></c></row>',
    );
    parts.set(sheet1, rows.replace("<sheetData>", '<dimension ref="A1:B2"/><sheetData>'));
  });
  const grid = (await readFile(data)).grid();
  expect(grid.width).toBe(3);
  expect(grid.rows.at(-1)).toEqual({ line: 5, cells: [null, null, { t: "n", v: 2 }] });
});

test("refuses a workbook whose cells the parser would drop", async () => {
  const row = '<row r="1"><c r="A1" t="str"><v>a</v></c><c\n r="B1"><v>99</v></c></row>';
  const book = await readFile(await workbook(row));
  expect(() => book.grid()).toThrow("corrupt");
  const split = await readFile(
    await workbook('<row r="1"><c r="A1"><v>1<![CDATA[2]]></v></c></row>'),
  );
  expect(() => split.grid()).toThrow("unsupported");
});

test("refuses a missing sheet relation instead of reading another sheet", async () => {
  const data = await repack(sheetFile({ A: [[1]], B: [[2]] }), (parts) => {
    const path = "xl/_rels/workbook.xml.rels";
    parts.set(path, (parts.get(path) ?? "").replace(/<Relationship [^<>]*sheet2\.xml[^<>]*>/, ""));
  });
  await expect(readFile(data)).rejects.toMatchObject({ code: "corrupt" });
  const entries = new Map([
    ["xl/workbook.xml", xml('<sheets><sheet name="x id=\'rId9\'" r:id="rId3"/></sheets>')],
    ["xl/_rels/workbook.xml.rels", xml('<Relationship Id="rId3" Target="/xl/custom.xml"/>')],
    ["xl/custom.xml", xml("<row/>")],
  ]);
  expect(worksheetFiles(entries, ["x"]).get("x")).toBe(entries.get("xl/custom.xml"));
});

it.each([
  "<row><c",
  "<row><c>",
  "<row><c><c>",
  "<row></c>",
  '<row r="1048577"><c/>',
  '<hyperlink ref="B4:A1"/>',
  '<hyperlink ref="invalid"/>',
  '<row><c t="str"><v>&#x110000;</v></c></row>',
])("refuses malformed sheet XML %s", (text) => {
  expect(() => scanWorksheet(xml(text))).toThrow();
});

test("announces the cell budget before SheetJS parses the sheet", async () => {
  const far =
    '<row r="1"><c r="A1"><v>1</v></c></row><row r="125"><c r="XFD125"><v>1</v></c></row>';
  const book = await readFile(await workbook(far));
  vi.mocked(XLSX.read).mockClear();
  // 125 rows of 16,384 columns.
  expect(() => book.grid()).toThrow(
    expect.objectContaining({ code: "cells", details: ["2048000"] }),
  );
  expect(XLSX.read).not.toHaveBeenCalled();
  const wide = sheetFile(
    { Data: [[1, ...Array<null>(200).fill(null), 1], ...Array<[]>(8000).fill([]), [1]] },
    "biff8",
  );
  expect(() => XLSX.read(wide)).not.toThrow();
  const old = await readFile(wide);
  // 8,002 rows of 202 columns.
  expect(() => old.grid()).toThrow(expect.objectContaining({ details: ["1616404"] }));
});

test("reports the size, an empty file and an unreadable file", async () => {
  await expect(readFile(new ArrayBuffer(limits.size + 1))).rejects.toMatchObject({ code: "size" });
  await expect(readFile(new ArrayBuffer(0))).rejects.toMatchObject({ code: "empty" });
  const data = sheetFile({ Data: [[1]] }, "biff8");
  for (const [message, code] of [
    ["File is password-protected", "encrypted"],
    ["out of memory", "memory"],
    ["bad record", "corrupt"],
  ] as const) {
    vi.mocked(XLSX.read).mockImplementationOnce(() => {
      throw new Error(message);
    });
    await expect(readFile(data)).rejects.toMatchObject({ code });
  }
  const ole = new Uint8Array(1024);
  ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  await expect(readFile(ole.buffer)).rejects.toMatchObject({ code: "corrupt" });
  ole.set(Buffer.from("EncryptedPackage", "utf16le"), 128);
  await expect(readFile(ole.buffer)).rejects.toMatchObject({ code: "encrypted" });
});

test("goes by the content: a text named .xls is read, a web page or a PDF is refused", async () => {
  expect(values((await readFile(bytes("Ref\tPrix\nA\t1,5"))).grid())).toEqual([
    ["Ref", "Prix"],
    ["A", "1,5"],
  ]);
  for (const text of ["\n<html><table>", "<?xml version='1.0'?>", "%PDF-1.7", "a;b\0"]) {
    await expect(readFile(bytes(text))).rejects.toMatchObject({ code: "unsupported" });
  }
});

test.each(["&#128512;", "&#x1F600;", "\u{1f600}"])(
  "keeps an emoji written as %s",
  async (emoji) => {
    const shared =
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<si><t>Bravo ${emoji}</t></si></sst>`;
    const named = await repack(sheetFile({ Clients: [["x"]] }), (parts) => {
      parts.set("xl/sharedStrings.xml", shared);
      parts.set(sheet1, rowsXml('<row r="1"><c r="A1" t="s"><v>0</v></c></row>'));
    });
    expect(values((await readFile(named)).grid())).toEqual([["Bravo \u{1f600}"]]);
    const cell = `<c r="A1" t="inlineStr"><is><t>Bravo ${emoji} &#233;&#8364;</t></is></c>`;
    const inline = await workbook(`<row r="1">${cell}</row>`);
    expect(values((await readFile(inline)).grid())).toEqual([["Bravo \u{1f600} \u00e9\u20ac"]]);
  },
);

test("opens the first visible sheet", async () => {
  const data = await repack(sheetFile({ Notes: [["n"]], Clients: [["c"]] }), (parts) => {
    const book = parts.get("xl/workbook.xml") ?? "";
    parts.set("xl/workbook.xml", book.replace('name="Notes"', 'name="Notes" state="hidden"'));
  });
  const book = await readFile(data);
  expect(book.sheets).toEqual(["Notes", "Clients"]);
  expect(book.first).toBe("Clients");
  expect(values(book.grid())).toEqual([["c"]]);
});
