import { expect, it, test } from "vitest";
import { compare } from "../test/tables";
import { defaultOptions, readersOf } from "./canonical";
import type { Cell } from "./model";
import { isWritingOf, splitUnit } from "./typed";

const n = (v: number, z?: string): Cell => (z ? { t: "n", v, z } : { t: "n", v });
const reader = readersOf({ old: [], new: [] }, defaultOptions).read[0];
const same = (cell: Cell, text: string) => isWritingOf(cell, { t: "s", v: text }, reader);

it.each<[Cell, string]>([
  [n(4.4, '#,##0.00 "€"'), "4,40 €"],
  [n(1234.5), "1\u202f234,50 €"],
  [n(-1234.5, "$#,##0.00"), "-$1,234.50"],
  [n(-5, "[$€-40C]0.00"), "-5,00 €"],
  [n(12, "0.00 [$CHF]"), "CHF 12.00"],
  [n(0.055, "0.0%"), "5,5 %"],
  [n(0.07), "7%"],
  [n(0.375, "hh:mm"), "09:00"],
  [n(1.5, "[h]:mm:ss"), "36:00:00"],
  [{ t: "b", v: true }, "VRAI"],
  [{ t: "b", v: false }, "false"],
])("%j is written %s", (cell, text) => {
  expect(same(cell, text)).toBe(true);
});

it.each<[Cell, string]>([
  [n(4.4, '0.00 "€"'), "4,41 €"],
  [n(4.4, '0.00 "€"'), "$4.40"],
  [n(5), "5 kg"],
  [n(5), "5 %"],
  [n(1234), "1,234 €"],
  [n(0.376, "hh:mm"), "09:00"],
  [n(9), "09:00"],
  [n(45000, "dd/mm/yyyy"), "45000 €"],
  [{ t: "b", v: true }, "FAUX"],
  [{ t: "e", v: "#N/A" }, "#N/A"],
])("%j is not %s", (cell, text) => {
  expect(same(cell, text)).toBe(false);
});

test("splits one unit only", () => {
  expect(splitUnit("€ 12,5")).toEqual({ number: "12,5", unit: "€" });
  expect(splitUnit("$12 €")).toBeNull();
  expect(splitUnit("--$5")).toBeNull();
  expect(splitUnit("12")).toBeNull();
});

test("a workbook equals its own CSV, and the page says so", () => {
  const header = ["Ref", "Price", "On"];
  const typed = [header, ["A", 1234, true], ["B", 0.5, false]];
  const text = [header, ["A", "1,234 €", "VRAI"], ["B", "0,50 €", "FAUX"]];
  // 0,50 € proves the comma: 1,234 € is 1.234 €, a real change.
  expect(compare(typed, text).list).toEqual([
    ["modified", 2, 2, "Price"],
    ["unchanged", 3, 3],
  ]);
  expect(compare(typed, text).retyped.count).toBe(3);
  expect(compare(typed, text, [0], { readText: false }).counts.modified).toBe(2);
  // Two texts are never converted from one currency to another.
  const euro = [
    ["Ref", "P"],
    ["A", "5 €"],
  ];
  expect(
    compare(euro, [
      ["Ref", "P"],
      ["A", "5 $"],
    ]).counts.modified,
  ).toBe(1);
});

test("a very long text is refused at once", () => {
  const start = performance.now();
  expect(splitUnit("1" + " ".repeat(300_000) + "x")).toBeNull();
  expect(performance.now() - start).toBeLessThan(200);
});

it.each<[Cell, string, boolean]>([
  [n(100, '#,##0.00 "DH"'), "100,00 €", false],
  [n(100, '#,##0.00 "DH"'), "100,00 DH", true],
  [n(100, "[$CA$-1009]0.00"), "$100.00", false],
  [n(100, '0" kg"'), "100 kg", true],
  [n(100, 'General" €"'), "100 €", true],
  [n(1000, "00000"), "01000", true],
  [n(1000, "00000"), "1001", false],
  [n(1000), "01000", false],
  [n(20, '0.00" %"'), "20,00 %", true],
  [n(0.05, '0" %"'), "5 %", false],
  [n(1100, '# ##0" m² utiles"'), "1 100 m² utiles", true],
  [n(-5, '0.00 "€";(0.00 "€")'), "(5,00 €)", true],
  [n(5, '0.00 "€"'), "(5,00 €)", false],
  [n(0, '0.00 "€";-0.00 "€";"-"?? "€"'), " -   € ", true],
  [n(1, '0.00 "€"'), "-   €", false],
  [n(0.75, "h:mm AM/PM"), "6:00 PM", true],
  [n(0, "h:mm AM/PM"), "12:00 AM", true],
  [n(0.75, "h:mm AM/PM"), "6:00 AM", false],
])("%j against %s: %s", (cell, text, expected) => {
  expect(same(cell, text)).toBe(expected);
});
