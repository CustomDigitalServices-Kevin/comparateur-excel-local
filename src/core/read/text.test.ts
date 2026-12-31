import { expect, it, test } from "vitest";
import { bytes, values } from "../../test/files";
import { limits } from "../limits";
import { readText } from "./text";

const grid = (text: string) => readText(bytes(text)).grid();

it.each([
  [";", "Ref;Prix\nA;1,5\nB;2,5"],
  [",", 'Ref,Price\nA,"1,5"\nB,2.5'],
  ["\t", "1,00\t2,00\n4,00\t5,00"],
  ["|", "1,00|2,00\n4,00|5,00"],
  // The semicolon has more votes but breaks the quotes.
  [",", '"Ville",Note;interne\n"Paris",Bon;vu'],
])("finds the separator %j", (separator, text) => {
  expect(grid(text)).toMatchObject({ separator, width: 2 });
});

test("follows a sep= line and keeps the row numbers of Excel", () => {
  const { rows, separator } = grid('sep=,\r\n"a\nb",c;d\r\n\r\ne');
  expect(separator).toBe(",");
  expect(rows).toEqual([
    {
      line: 1,
      cells: [
        { t: "s", v: "a\nb" },
        { t: "s", v: "c;d" },
      ],
    },
    { line: 2, cells: [null, null] },
    { line: 3, cells: [{ t: "s", v: "e" }, null] },
  ]);
});

test("decodes UTF-8, UTF-16 with or without a mark, and Windows-1252", () => {
  const text = "Nom;Ville\nZoé;Orléans";
  const wide = Buffer.from(text, "utf16le");
  const swapped = Buffer.from(wide).swap16();
  for (const [data, encoding] of [
    [Buffer.from("\ufeff" + text), "utf-8"],
    [wide, "utf-16le"],
    [Buffer.concat([Buffer.from([0xff, 0xfe]), wide]), "utf-16le"],
    [swapped, "utf-16be"],
    [Buffer.concat([Buffer.from([0xfe, 0xff]), swapped]), "utf-16be"],
    [Buffer.from(text, "latin1"), "windows-1252"],
  ] as const) {
    const result = readText(Uint8Array.from(data).buffer).grid();
    expect(result.encoding).toBe(encoding);
    expect(values(result)[1]).toEqual(["Zoé", "Orléans"]);
  }
  const broken = Uint8Array.from([0xff, 0xfe, 0x00, 0xd8]).buffer;
  expect(() => readText(broken)).toThrow("corrupt");
});

it.each(['"closed"extra', '"unfinished'])("locates the bad quotes of %s", (bad) => {
  expect(() => grid('A;B\r\n"first\nnext";2\r\nbad;' + bad)).toThrow(
    expect.objectContaining({ code: "quotes", details: ["4", "bad;" + bad] }),
  );
});

test("reports an empty text and the budgets", () => {
  expect(() => grid(";;\n;;")).toThrow("empty");
  expect(() => grid(";".repeat(limits.columns))).toThrow("dimensions");
  expect(() => grid(";".repeat(999) + "\n".repeat(1501))).toThrow("cells");
  expect(() => grid("a" + "\n".repeat(limits.rows + 1))).toThrow("dimensions");
});

test("refuses a binary file instead of reading one odd column", async () => {
  const { readFile } = await import("./index");
  const data = Uint8Array.from([0x89, 0xff, 0x03, 0x41, 0xe9, 0x01, 0x42]).buffer;
  await expect(readFile(data)).rejects.toMatchObject({ code: "unsupported" });
});
