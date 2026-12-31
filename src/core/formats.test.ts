import { expect, it, test } from "vitest";
import { fromSerial, kindOf, numberCell, toSerial, unitOf } from "./formats";

it.each([
  [undefined, "number"],
  ["General", "number"],
  ["#,##0.00\\ [$€-40C];[Red]-#,##0.00", "number"],
  ['0" jours"', "number"],
  ["0.00%", "percent"],
  ["m/d/yy", "date"],
  ["[$-409]mmmm;@", "date"],
  ["dd/mm/yyyy\\ hh:mm", "datetime"],
  ["h:mm AM/PM", "time"],
  ["mm:ss", "time"],
  ["[h]:mm", "duration"],
] as const)("classifies the format %s as %s", (format, kind) => {
  expect(kindOf(format)).toBe(kind);
  expect(kindOf(format)).toBe(kind);
});

test("keeps its table of formats bounded", () => {
  for (let i = 0; i < 5100; i++) expect(kindOf(`0"${String(i)}"`)).toBe("number");
});

test("converts serial numbers of the 1900 calendar, with its false leap day", () => {
  // Microsoft: January 1, 1900 is 1 and January 1, 2008 is 39448.
  for (const [serial, date] of [
    [1, "1900-01-01"],
    [59, "1900-02-28"],
    [61, "1900-03-01"],
    [39448, "2008-01-01"],
  ] as const) {
    expect(fromSerial(serial)).toBe(Date.parse(date));
    expect(toSerial(Date.parse(date))).toBe(serial);
  }
  expect(fromSerial(60)).toBeNull();
  expect(fromSerial(-1)).toBeNull();
  expect(fromSerial(2_958_466)).toBeNull();
});

test("moves only the dates of the 1904 calendar", () => {
  expect(numberCell(1, "m/d/yy", true)).toEqual({ t: "n", v: 1463, z: "m/d/yy" });
  expect(numberCell(1, "[h]:mm", true)).toEqual({ t: "n", v: 1, z: "[h]:mm" });
  expect(numberCell(1, "General", true)).toEqual({ t: "n", v: 1 });
});

it.each([
  ['#,##0.00 "€"', "€"],
  ["#,##0.00\\ [$€-40C]", "€"],
  ["[$$-409]#,##0.00", "$"],
  ["[$CA$-1009]#,##0.00", "CA$"],
  ["[$kr-41D] 0.00", "kr"],
  ['_-* #,##0.00\\ "DH"_-;-* #,##0.00\\ "DH"_-;_-* "-"??\\ "DH"_-;_-@_-', "DH"],
  ['0.0" EUR"', "€"],
  ['# ##0" kg"', "kg"],
  ["$#,##0", "$"],
  ["0.00", null],
  ["General", null],
  ['General" €"', "€"],
  ['General" Dége"', "Dége"],
  ['0.00" %"', "%"],
  ["0.00E+00", null],
  ["[Red]0.0%;(0)", null],
  ["dd/mm/yyyy", null],
  [undefined, null],
])("the format %s prints %s", (format, unit) => {
  expect(unitOf(format)).toBe(unit);
});
