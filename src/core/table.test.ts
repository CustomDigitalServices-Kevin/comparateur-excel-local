import { expect, test } from "vitest";
import { toGrid, toTable, type Value } from "../test/tables";
import { defaultOptions } from "./canonical";
import { sameAbove } from "./compare";
import { buildTable, columnLetter, pairColumns } from "./table";

test("names the columns as Excel does", () => {
  expect([0, 25, 26, 701, 702, 16383].map(columnLetter)).toEqual([
    "A",
    "Z",
    "AA",
    "ZZ",
    "AAA",
    "XFD",
  ]);
});

test("skips a title above the header and counts the blank rows", () => {
  const table = toTable([
    ["Price list 2026"],
    [null],
    ["Ref", "Name", "Price"],
    ["A", "Screw", 1],
    [null, "", null],
    ["B", null, 2],
  ]);
  expect(table.headerLine).toBe(3);
  expect(table.rows.map(({ line }) => line)).toEqual([4, 6]);
  expect(table.blankRows).toBe(1);
});

test("does not take the first data row for the header when a name is missing", () => {
  const table = toTable([
    ["Ref", null, "Price"],
    ["A", "z", 1],
    ["B", "y", 2],
  ]);
  expect(table.headerLine).toBe(1);
  expect(table.unnamed).toEqual(["B"]);
  const text = toTable([
    ["Shop", "North"],
    ["Ref", null, "Price"],
    ["A", "z", "1,50"],
  ]);
  expect(text.headerLine).toBe(2);
  // A header made of years is wide enough and has no names above it.
  const years = toTable([["Sales"], ["Product", 2024, 2025], ["A", 1, 2]]);
  expect(years.headerLine).toBe(2);
});

test("obeys the chosen header row and refuses a blank one", () => {
  const grid = toGrid([["a", "b"], [null], ["c", "d"]]);
  expect(buildTable(grid, 3).columns.map(({ name }) => name)).toEqual(["c", "d"]);
  for (const line of [2, 9]) expect(() => buildTable(grid, line)).toThrow("header");
  expect(() => buildTable({ ...grid, rows: [] })).toThrow("header");
});

test("reports columns without a header and numbers repeated names", () => {
  const table = toTable([
    ["Ref", "Price", null, "Price", "Price (2)", null, 2026],
    ["A", 1, "note", 2, 3, null, 4],
  ]);
  expect(table.columns.map(({ name }) => name)).toEqual([
    "Ref",
    "Price",
    "Price (2)",
    "Price (2) (2)",
    "2026",
  ]);
  expect(table.unnamed).toEqual(["C"]);
  expect(table.repeated).toEqual(["Price", "Price (2)"]);
});

test("writes a date header in full", () => {
  const grid = toGrid([["Ref", null, null]]);
  const row = grid.rows[0];
  if (!row) throw new Error("Missing row");
  row.cells[1] = { t: "n", v: 46016, z: "mmm-yy" };
  row.cells[2] = { t: "n", v: 60, z: "m/d/yy" };
  expect(buildTable(grid, 1).columns.map(({ name }) => name)).toEqual(["Ref", "2025-12-25", "60"]);
});

test("pairs columns by name whatever their order, case and spaces", () => {
  const old = toTable([["Ref", "Unit  price", "Old"]]);
  const next = toTable([["New", " unit price ", "REF"]]);
  expect(pairColumns(old, next)).toEqual({
    renamed: [
      ["Unit price", "unit price"],
      ["Ref", "REF"],
    ],
    shared: [
      { name: "unit price", old: 1, new: 1 },
      { name: "REF", old: 0, new: 2 },
    ],
    removed: [{ name: "Old", index: 2 }],
    added: [{ name: "New", index: 0 }],
  });
});

test("pairs the headers that only differ by an accent or a punctuation mark", () => {
  const one = toTable([
    ["Réf.", "Prix_HT", "Taux %", "Taux €", "N°"],
    [1, 2, 3, 4, 5],
  ]);
  const two = toTable([
    ["prix ht", "REF", "Taux", "Taux €", "N °"],
    [1, 2, 3, 4, 5],
  ]);
  const { shared, removed, added } = pairColumns(one, two);
  expect(shared.map((pair) => [pair.name, pair.old, pair.new])).toEqual([
    ["prix ht", 1, 0],
    ["REF", 0, 1],
    ["Taux €", 3, 3],
    ["N °", 4, 4],
  ]);
  expect([removed, added].map((list) => list.map(({ name }) => name))).toEqual([
    ["Taux %"],
    ["Taux"],
  ]);
  // Two candidates: nothing is paired by a guess.
  const twice = pairColumns(
    toTable([["Réf."], [1]]),
    toTable([
      ["Ref", "Réf"],
      [1, 2],
    ]),
  );
  expect(twice.shared).toEqual([]);
});

test("finds a header made of names and years below a title of two cells", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ["A" + String(i), 2000 + i, 200 + i]);
  const title = ["Supplier list", "Confidential"];
  expect(toTable([title, ["Ref", 2024, 2025], ...rows]).headerLine).toBe(2);
  expect(toTable([title, ["Ref", "2024", "01/2025"], ...rows]).headerLine).toBe(2);
});

test("keeps a header of texts that misses several names", () => {
  const cities = ["Lyon", "Metz", "Lyon", "Nice"];
  const rows = cities.map((city, i) => ["A0" + String(i), "n", city, "x" + city, "y"]);
  const table = toTable([["Ref", "Name", "City"], ...rows]);
  expect([table.headerLine, table.unnamed]).toEqual([1, ["D", "E"]]);
  // A title of two cells above a full header stays a title.
  expect(toTable([["Prices", "2025 list"], ["Ref", "Name", "City"], ...rows]).headerLine).toBe(2);
});

test("does not mix up Rate 1.5 and Rate 15", () => {
  const { shared } = pairColumns(toTable([["Rate 1.5"], [1]]), toTable([["Rate 15"], [1]]));
  expect(shared).toEqual([]);
});

test("a remark beside some rows never turns a data row into the header", () => {
  const header = ["Ref", "Name", "Price"];
  const rows = Array.from({ length: 40 }, (_, i): Value[] => ["A" + String(i), "n", i]);
  const noted = (...lines: number[]) => [
    header,
    ...rows.map((row, i) => (lines.includes(i) ? [...row, "check"] : row)),
  ];
  for (const lines of [[0], [2], [18], [1, 2, 3], Array.from({ length: 18 }, (_, i) => i + 1)]) {
    expect(toTable(noted(...lines)).headerLine, String(lines)).toBe(1);
  }
  expect(toTable(noted(2).slice(0, 5)).headerLine).toBe(1);
  expect(
    toTable([
      ["Ref", "P"],
      ["A", 1],
      ["B", 2, "note"],
      ["C", 3],
    ]).headerLine,
  ).toBe(1);
});

test("reports every filled row above the header", () => {
  const second = [
    ["Ref", "Name", "City", "Phone"],
    ["a", "b", "c", "d"],
    ["e", "f", "g", "h"],
  ];
  const table = toTable([["Title"], ["Ref", "Price"], ["A", 1], ["B", 2], [null], ...second]);
  expect([table.headerLine, table.above.map(({ line }) => line)]).toEqual([6, [1, 2, 3, 4]]);
  expect(toTable(second).above).toEqual([]);
});

test("a minus sign in a header counts", () => {
  expect(pairColumns(toTable([["T -5"], [1]]), toTable([["T 5"], [1]])).shared).toEqual([]);
});

test("a list of one column with remarks keeps its header", () => {
  const list = Array.from({ length: 12 }, (_, i): Value[] => ["DOS-" + String(100 + i)]);
  for (const i of [4, 6, 9]) list[i]?.push("call back");
  expect(toTable([["File"], ...list]).headerLine).toBe(1);
  const gap = [
    ["Ref", "Price"],
    ["A", 1],
    ["B"],
    ["C", 3, "x"],
    ["D", 4, "x"],
    ["E", 5],
    ["F", 6, "x"],
  ];
  expect(toTable(gap).headerLine).toBe(1);
});

test("tells when the rows above the headers differ, whatever their shape", () => {
  const table = (name: string) =>
    toTable([["Suppliers"], ["Durand"], [name], [null], ["Ref", "Price"], ["A", 1], ["B", 2]]);
  expect(table("Martin").headerLine).toBe(5);
  expect(sameAbove(table("Martin"), table(" Martin"))).toBe(true);
  expect(sameAbove(table("Martin"), table("Petit"))).toBe(false);
});

test("sees a value that moves to another column, or another currency, above the headers", () => {
  const table = (...row: Value[]) =>
    toTable([
      ["Account", "Debit", "Credit"],
      row,
      [null],
      ["Ref", "Name", "City", "Price"],
      ["A", "x", "Lyon", 1],
      ["B", "y", "Metz", 2],
    ]);
  const bank = table("Bank", 100, null);
  expect(bank.headerLine).toBe(4);
  expect(sameAbove(bank, table("Bank", 100, null))).toBe(true);
  expect(sameAbove(bank, table("Bank", null, 100))).toBe(false);
  expect(sameAbove(table("Bank", "1.1", null), table("Bank", "1.10", null))).toBe(false);
  const day = table("Bank", { v: 46000, z: "dd/mm/yyyy" }, null);
  const typed = table("Bank", "09/12/2025", null);
  expect(sameAbove(day, typed, { ...defaultOptions, order: "DMY" })).toBe(true);
  expect(sameAbove(day, typed, { ...defaultOptions, order: "MDY" })).toBe(false);
  const price = (z: string) => table("Bank", { v: 100, z }, null);
  expect(sameAbove(price('0.00 "€"'), price('0.00 "$"'))).toBe(false);
  expect(sameAbove(price('0.00 "€"'), table("Bank", "100,00 €", null))).toBe(true);
});

test("names the columns paired under another writing, and keeps the hour of a header", () => {
  const { renamed } = pairColumns(
    toTable([
      ["Réf.", "P"],
      [1, 2],
    ]),
    toTable([
      ["REF", "P"],
      [1, 2],
    ]),
  );
  expect(renamed).toEqual([["Réf.", "REF"]]);
  const hour = toTable([
    [{ v: 46030.25, z: "dd/mm/yyyy hh:mm" }, "P"],
    ["a", 1],
  ]);
  expect(hour.columns[0]?.name).toBe("2026-01-08 06:00:00");
  // The first row of a file without headers: its currency is not lost.
  const price = (z: string) =>
    toTable([
      ["A1", { v: 100, z }],
      ["A2", 5],
    ]);
  const { removed, added } = pairColumns(price('0 "€"'), price('0 "$"'));
  expect([removed, added].map(([column]) => column?.name)).toEqual(["100 €", "100 $"]);
});

test("accepts a header far below the first rows", () => {
  const rows = Array.from({ length: 130_000 }, (_, i): Value[] => ["l" + String(i), "0"]);
  const grid = toGrid([...rows, ["Ref", "P"], ["a", "1"]]);
  const table = buildTable(grid, 130_001);
  expect(table.above).toHaveLength(130_000);
  expect(sameAbove(table, table)).toBe(true);
});
