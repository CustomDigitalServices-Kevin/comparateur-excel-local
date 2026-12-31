import { expect, test } from "vitest";
import { toTable, type Value } from "../test/tables";
import { suggestKey } from "./suggest";
import { pairColumns } from "./table";

const suggest = (a: Value[][], b: Value[][]) => {
  const [old, next] = [toTable(a), toTable(b)];
  const pairing = pairColumns(old, next);
  return suggestKey(old, next, pairing).map((key) => pairing.shared[key]?.name);
};

test("suggests the identifier, even with a duplicate", () => {
  const header = ["City", "Ref", "Price"];
  const before = [header, ["Lyon", 1, 9], ["Lyon", 2, 8], ["Metz", 3, 7], ["Metz", 3, 6]];
  const after = [header, ["Lyon", 1, 9.5], ["Lyon", 2, 8.5], ["Metz", 3, 7]];
  expect(suggest(before, after)).toEqual(["Ref"]);
  expect(suggest([header], [header])).toEqual(["City"]);
  expect(suggest([["a"], [1]], [["b"], [1]])).toEqual([]);
});

test("never prefers an amount that happens to be unique", () => {
  const header = ["CA", "Client"];
  const before = [header, [510, "X"], [620, "Y"], [730, "Y"], [840, "Z"]];
  expect(suggest(before, before)).toEqual(["Client"]);
});

test("a line number that shifted loses to the column that keeps the rows alike", () => {
  const header = ["Line", "Name", "City"];
  const names = Array.from({ length: 30 }, (_, i) => "n" + String(i));
  const rows = (list: string[]) => list.map((name, i) => [i + 1, name, "c" + name]);
  expect(suggest([header, ...rows(names)], [header, ...rows(["new", ...names])])).toEqual(["Name"]);
});

test("joins two or three columns when none is enough", () => {
  const line = (shop: number, month: number, item: number, sales: number) => [
    "S" + String(shop),
    "2025-" + String(month).padStart(2, "0"),
    "I" + String(item),
    sales,
  ];
  const all = Array.from({ length: 64 }, (_, i) => [i % 4, (i >> 2) % 4, i >> 4] as const);
  const table = (change: number) => [
    ["Shop", "Month", "Item", "Sales"],
    ...all.map(([a, b, c], i) => line(a, b + 1, c, 100 + i + (i % 5 ? 0 : change))),
  ];
  expect(suggest(table(0), table(1000))).toEqual(["Shop", "Month", "Item"]);
  const two = (change: number) => table(change).filter((row, i) => !i || row[2] === "I0");
  expect(suggest(two(0), two(1000))).toEqual(["Shop", "Month"]);
});

test("an amount or a date that is unique by chance does not hide the real key", () => {
  const range = Array.from({ length: 40 }, (_, i) => i);
  const keep = (header: Value[], row: (i: number) => Value[]) => {
    const table = [header, ...range.map(row)];
    return suggest(table, table);
  };
  expect(
    keep(["N° commande", "Ligne", "Article", "Qté", "PU"], (i) => [
      "C" + String(i >> 2),
      (i % 4) + 1,
      "a" + String(i % 9),
      i % 7,
      i + 0.5,
    ]),
  ).toEqual(["N° commande", "Ligne"]);
  expect(
    keep(["Nom", "Prénom", "Service", "Salaire", "Date d'entrée"], (i) => [
      "n" + String(i % 8),
      "p" + String(i >> 3),
      "s" + String(i % 3),
      2000 + i,
      new Date(Date.UTC(2020, 0, i + 1)),
    ]),
  ).toEqual(["Nom", "Prénom"]);
  expect(
    keep(["Site", "Réf", "Qté"], (i) => ["S" + String(i % 2), "R" + String(i >> 1), 100 + i]),
  ).toEqual(["Site", "Réf"]);
});

test("is not misled by a name that only looks like an identifier", () => {
  const items = ["Rent", "Travel", "Salaries", "Taxes", "Phones", "Energy", "Paper", "Bank"];
  const table = (header: Value[], row: (i: number) => Value[]) => [
    header,
    ...items.map((_, i) => row(i)),
  ];
  const budget = table(["Poste", "N-1", "N"], (i) => [
    items[i] ?? "",
    48_000 + i * 700,
    50_000 + i * 900,
  ]);
  expect(suggest(budget, budget)).toEqual(["Poste"]);
  const stock = (saw: number) =>
    table(["Item", "Number of units", "Location"], (i) => [
      items[i] ?? "",
      i ? 30 + i : saw,
      "A" + String(i % 3),
    ]);
  expect(suggest(stock(21), stock(19))).toEqual(["Item"]);
  const clients = (code: string) =>
    table(["Client", "Code postal", "Ville", "CA 2026"], (i) => [
      items[i] ?? "",
      i ? "6900" + String(i) : code,
      "V" + String(i),
      i * 50,
    ]);
  expect(suggest(clients("38000"), clients("38100"))).toEqual(["Client"]);
  const orders = table(["Client", "N° facture", "Montant"], (i) => [
    "C" + String(i % 3),
    900 + i,
    i * 7,
  ]);
  expect(suggest(orders, orders)).toEqual(["N° facture"]);
});
