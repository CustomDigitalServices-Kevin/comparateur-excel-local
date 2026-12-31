import { expect, test } from "vitest";
import { compare, type Value } from "../test/tables";

const old: Value[][] = [
  ["Ref", "Name", "Price", "Stock"],
  ["A", "Screw", 1.5, 10],
  ["B", "Nut", 2, 20],
  ["C", "Bolt", 3, 30],
  ["D", "Washer", 4, 40],
];

test("FICHE: isole les lignes ajoutées, supprimées, modifiées et inchangées", () => {
  const next: Value[][] = [
    ["Ref", "Name", "Price", "Stock"],
    ["E", "Hook", 5, 50],
    ["C", "Bolt M8", 3, 31],
    ["A", "Screw", 1.5, 10],
    ["B", "Nut", 2.5, 20],
  ];
  const result = compare(old, next);
  expect(result.list).toEqual([
    ["added", null, 2],
    ["modified", 4, 3, "Name", "Stock"],
    ["unchanged", 2, 4],
    ["modified", 3, 5, "Price"],
    ["removed", 5, null],
  ]);
  expect(result.counts).toEqual({ modified: 2, added: 1, removed: 1, unchanged: 1 });
  expect(result.changedCells).toBe(3);
});

test("FICHE: inverser l'ordre des lignes ne crée aucun faux changement", () => {
  const [header = [], ...rows] = old;
  const result = compare(old, [header, ...rows.reverse()]);
  expect(result.counts).toEqual({ modified: 0, added: 0, removed: 0, unchanged: 4 });
  expect(result.conflicts).toEqual([]);
});

test("FICHE: signale les clés dupliquées avec leurs lignes, sans les apparier", () => {
  const next: Value[][] = [...old, ["B", "Nut", 9, 9], ["F", "x", 1, 1], ["F", "x", 1, 1]];
  const result = compare(old, next);
  expect(
    result.conflicts.map(({ kind, key, old: a, new: b }) => [
      kind,
      key[0]?.v,
      a.map(({ line }) => line),
      b.map(({ line }) => line),
    ]),
  ).toEqual([
    // The single row of the old file is left out too: nothing tells which row it became.
    ["duplicate", "B", [3], [3, 6]],
    ["duplicate", "F", [], [7, 8]],
  ]);
  expect(result.counts).toEqual({ modified: 0, added: 0, removed: 0, unchanged: 3 });
  expect(result.skipped).toEqual({ old: 1, new: 4 });
});

test("finds a duplicate of the old file, and one created by the options", () => {
  const next = [["Ref"], ["a"], ["B"]];
  const before = [["Ref"], ["a"], ["A"], ["B"], ["B"]];
  expect(compare(before, next).conflicts.map(({ key }) => key[0]?.v)).toEqual(["B"]);
  const merged = compare(before, next, [0], { ignoreCase: true });
  expect(merged.conflicts.map(({ key }) => key[0]?.v)).toEqual(["a", "B"]);
  expect(merged.counts.unchanged).toBe(0);
});

test("reports empty keys on both sides without pairing them", () => {
  const result = compare(
    [
      ["Ref", "Price"],
      [null, 1],
      ["A", 1],
    ],
    [
      ["Ref", "Price"],
      [" ", 1],
      ["A", 1],
    ],
  );
  expect(result.conflicts).toMatchObject([
    { kind: "empty", key: [{ v: " " }], old: [{ line: 2 }], new: [{ line: 2 }] },
  ]);
  expect(result.counts.unchanged).toBe(1);
});

test("joins several key columns without collision, and accepts a partly empty key", () => {
  const header = ["Shop", "Ref", "Price"];
  const before = [header, ["a|b", "c", 1], ["x", null, 2], [null, null, 3]];
  const next = [header, ["a", "b|c", 1], ["x", null, 2], [null, null, 3]];
  const result = compare(before, next, [0, 1]);
  expect(result.list).toEqual([
    ["added", null, 2],
    ["unchanged", 3, 3],
    ["removed", 2, null],
  ]);
  expect(result.conflicts.map(({ kind }) => kind)).toEqual(["empty"]);
  // The parts of a key keep the order chosen by the user.
  const twice = compare([header, ["x", "r", 1], ["x", "r", 2]], [header], [1, 0]);
  expect(twice.conflicts[0]?.key.map((cell) => cell?.v)).toEqual(["r", "x"]);
});

test("a column moved, added or removed never modifies a row", () => {
  const next = [
    ["Stock", "Color", "Ref", "Price"],
    [10, "red", "A", 1.5],
  ];
  const result = compare(old.slice(0, 2), next);
  expect(result.counts.unchanged).toBe(1);
  expect(result.pairing.added.map(({ name }) => name)).toEqual(["Color"]);
  expect(result.pairing.removed.map(({ name }) => name)).toEqual(["Name"]);
});

test("the same data typed or stored as text gives no change", () => {
  const typed = [
    ["Ref", "Price", "Date"],
    [101, 1234.5, new Date("2025-12-25")],
    [102, 0.5, new Date("2026-01-02")],
  ];
  const text = [
    ["Ref", "Price", "Date"],
    ["102", "0,50", "02/01/2026"],
    ["101", "1 234,50", "25/12/2025"],
  ];
  expect(compare(typed, text).counts).toMatchObject({ unchanged: 2, modified: 0 });
  expect(compare(typed, text, [0], { readText: false }).counts).toMatchObject({
    added: 2,
    removed: 2,
  });
});

test("sees a value that appears, disappears or changes type", () => {
  const before = [
    ["Ref", "x"],
    ["A", null],
    ["B", 1],
    ["C", 1],
  ];
  const after = [
    ["Ref", "x"],
    ["A", 1],
    ["B", null],
    ["C", true],
  ];
  expect(compare(before, after).counts.modified).toBe(3);
});

test("counts the equal values that are written differently, with an example", () => {
  const before = [
    ["App", "Version", "Price"],
    ["A", "1.1", "12,5"],
    ["B", "2.0", "3"],
  ];
  const after = [
    ["App", "Version", "Price"],
    ["A", "1.10", 12.5],
    ["B", "2.0", "3"],
  ];
  const result = compare(before, after);
  expect(result.counts).toMatchObject({ modified: 0, unchanged: 2 });
  const text = (v: string) => ({ t: "s", v });
  expect(result.rewritten).toEqual({
    count: 1,
    example: { column: "Version", old: text("1.1"), new: text("1.10") },
  });
  expect(result.retyped).toMatchObject({ count: 1, example: { column: "Price" } });
  const strict = compare(before, after, [0], { readText: false });
  expect(strict.counts.modified).toBe(1);
  expect([strict.rewritten.count, strict.retyped.count]).toEqual([0, 0]);
});

test("another column never settles a doubtful number", () => {
  const before = [
    ["Ref", "Weight", "Price"],
    ["A", "1.234", "12,50"],
  ];
  const result = compare(before, [
    ["Ref", "Weight", "Price"],
    ["A", 1234, 12.5],
  ]);
  expect(result.list).toEqual([["modified", 2, 2, "Weight"]]);
  expect(result.unsure).toEqual({ number: "1.234", date: null });
});

test("keeps apart the references that are the same number", () => {
  const before = [
    ["Sku", "Stock"],
    ["12.1", "3"],
    ["12.10", "4"],
    ["1 200", "5"],
  ];
  const after = [
    ["Sku", "Stock"],
    ["12.10", "9"],
    ["12.1", "3"],
    ["1 200", "5"],
  ];
  const result = compare(before, after);
  expect(result.conflicts).toEqual([]);
  expect(result.list).toEqual([
    ["modified", 3, 2, "Stock"],
    ["unchanged", 2, 3],
    ["unchanged", 4, 4],
  ]);
  // Without such a pair, a reference stored as a number still finds its text.
  expect(compare([["Sku"], [1200]], [["Sku"], ["1 200"]]).counts.unchanged).toBe(1);
});

test("a French and an American CSV of the same table are equal", () => {
  const header = ["Ref", "On", "Rate", "Price", "Hour"];
  const french = [
    header,
    ["A", "VRAI", "10,5%", "7,68 €", "09:01"],
    ["B", "FAUX", "2 %", "5 €", "10:00"],
  ];
  const english = [
    header,
    ["A", "TRUE", "10.5%", "€7.68", "9:01"],
    ["B", "TRUE", "3%", "$5", "10:01"],
  ];
  const result = compare(french, english);
  expect(result.list).toEqual([
    ["unchanged", 2, 2],
    ["modified", 3, 3, "On", "Rate", "Price", "Hour"],
  ]);
  expect(result.rewritten.count).toBe(4);
});

test("announces a date that became a plain number, and never merges huge numbers", () => {
  const dated = compare(
    [
      ["Ref", "D"],
      ["A", new Date("2025-12-25")],
    ],
    [
      ["Ref", "D"],
      ["A", 46016],
    ],
  );
  expect([dated.counts.unchanged, dated.retyped.count]).toEqual([1, 1]);
  const zeros = "0".repeat(400);
  const huge = compare(
    [
      ["Ref", "N"],
      ["A", "1" + zeros],
      ["B", "0," + zeros + "1"],
    ],
    [
      ["Ref", "N"],
      ["A", "2" + zeros],
      ["B", "0"],
    ],
  );
  expect(huge.counts.modified).toBe(2);
});

test("two currencies are a change, one instant written by two programs is not", () => {
  const table = (...cells: Value[]): Value[][] => [
    ["Ref", ...cells.map((_, i) => "c" + String(i))],
    ["A", ...cells],
  ];
  const price = (z: string) => table({ v: 100, z });
  const modified = (a: Value[][], b: Value[][]) => compare(a, b).counts.modified;
  expect(modified(price('#,##0.00 "€"'), price("[$$-409]#,##0.00"))).toBe(1);
  expect(modified(price('#,##0.00 "€"'), price("[$€-40C] 0"))).toBe(0);
  expect(modified(price('#,##0.00 "€"'), price("0.00"))).toBe(0);
  const instant = table({ v: 46030.69622685185, z: "dd/mm/yyyy hh:mm:ss" });
  expect(modified(instant, table("08/01/2026 16:42:34", "x"))).toBe(1);
  const texts = [
    ["Ref", "c0"],
    ["A", "08/01/2026 16:42:34"],
    ["B", "25/12/2025"],
  ];
  expect(compare(instant, texts).list[0]).toEqual(["unchanged", 2, 2]);
  const second = (n: number) => table({ v: 46030 + n / 86_400, z: "dd/mm/yyyy hh:mm:ss" });
  expect(modified(second(1), second(2))).toBe(1);
});

test("reads the short years of a CSV", () => {
  const typed = [
    ["Ref", "D"],
    ["A", new Date("2025-12-09")],
    ["B", new Date("1998-05-25")],
  ];
  const result = compare(typed, [
    ["Ref", "D"],
    ["A", "09/12/25"],
    ["B", "25/05/98"],
  ]);
  expect(result.counts.unchanged).toBe(2);
  // A reference made of two digits is no date.
  expect(
    compare([["Ref"], ["10-12-25"], ["30-12-25"]], [["Ref"], ["10.12.25"]]).counts,
  ).toMatchObject({ added: 1, removed: 2 });
});
