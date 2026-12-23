import { expect, test } from "vitest";
import { compare, toTable, type Value } from "../test/tables";
import { suggestKey } from "./compare";
import { pairColumns } from "./table";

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
    [101, 1234.5, 46016],
    [102, 0.5, 46024],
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

test("suggests the column that pairs the most rows, even with a duplicate", () => {
  const suggest = (a: Value[][], b: Value[][]) => {
    const [one, two] = [toTable(a), toTable(b)];
    return suggestKey(one, two, pairColumns(one, two));
  };
  const header = ["City", "Ref", "Price"];
  const before = [header, ["Lyon", 1, 9], ["Lyon", 2, 8], ["Metz", 3, 7], ["Metz", 3, 6]];
  const after = [header, ["Lyon", 1, 9.5], ["Lyon", 2, 8.5], ["Metz", 3, 7]];
  expect(suggest(before, after)).toBe(1);
  expect(suggest([header], [header])).toBe(0);
});
