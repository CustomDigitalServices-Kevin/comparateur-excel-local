import { expect, test } from "vitest";
import * as XLSX from "xlsx";
import { compare, type Value } from "../../test/tables";
import { fr } from "../../i18n/fr";
import type { Cell } from "../model";
import { readFile } from "../read";
import { inspectArchive } from "../read/archive";
import { writeWorkbook } from "./package";
import { type ReportInput, writeReport } from "./report";
import { needsQuote, type OutputCell } from "./sheet";
import { fills } from "./styles";

async function open(blob: Blob) {
  const data = await blob.arrayBuffer();
  const book = XLSX.read(data, { type: "array", cellStyles: true, cellNF: true });
  const at = (sheet: string, ref: string) => {
    const cell = book.Sheets[sheet]?.[ref] as XLSX.CellObject | undefined;
    const style = cell?.s as { fgColor?: { rgb?: string } } | undefined;
    const rgb = style?.fgColor?.rgb;
    return { v: cell?.v, t: cell?.t, z: cell?.z, f: cell?.f, fill: rgb };
  };
  const parts = new Map(
    [...(await inspectArchive(data))].map(([name, part]) => [name, new TextDecoder().decode(part)]),
  );
  return { data, book, at, parts };
}

async function report(old: Value[][], next: Value[][], change: Partial<ReportInput> = {}) {
  const { pairing, ...comparison } = compare(old, next, [...(change.keys ?? [0])]);
  const blob = await writeReport({
    comparison,
    pairing,
    keys: [0],
    labels: fr.workbook,
    sources: { old: "a.xlsx", new: "b.xlsx" },
    options: "",
    uncompared: [],
    ...change,
  });
  return open(blob);
}

const single = (cells: OutputCell[]) =>
  writeWorkbook([{ name: "S", widths: cells.map(() => 10), filter: false, rows: () => [cells] }]);
const rgb = (name: keyof typeof fills) => fills[name].slice(2);

const oldRows: Value[][] = [
  ["Ref", "Nom", "Prix", "Ancienne"],
  ["A", "Vis", 1.5, "x"],
  ["B", "Clou", 2, "x"],
  ["C", "Clé", 3, "x"],
  ["D", "Dé", 4, "x"],
  ["D", "Dé", 5, "x"],
];
const newRows: Value[][] = [
  ["Ref", "Nom", "Prix", "Neuve"],
  ["C", "Clé", 3, "y"],
  ["A", "Vis", 1.75, "y"],
  ["E", "Écrou", 6, "y"],
];

test("FICHE: exporte un classeur coloré avec les anciennes et nouvelles valeurs par cellule", async () => {
  const { at, book } = await report(oldRows, newRows);
  expect(book.SheetNames).toEqual(["Résumé", "Comparaison", "Modifications", "Clés à vérifier"]);
  const table = XLSX.utils.sheet_to_json<Value[]>(book.Sheets.Comparaison ?? {}, {
    header: 1,
    defval: null,
  });
  expect(table).toEqual([
    [
      "État",
      "Ligne ancien",
      "Ligne nouveau",
      "Ref",
      "Nom",
      "Prix (ancien)",
      "Prix (nouveau)",
      "Ancienne",
      "Neuve",
    ],
    ["Inchangée", 4, 2, "C", "Clé", 3, 3, "x", "y"],
    ["Modifiée", 2, 3, "A", "Vis", 1.5, 1.75, "x", "y"],
    ["Ajoutée", null, 4, "E", "Écrou", null, 6, null, "y"],
    ["Supprimée", 3, null, "B", "Clou", 2, null, "x", null],
    ["Clé en double", 5, null, "D", "Dé", 4, null, "x", null],
    ["Clé en double", 6, null, "D", "Dé", 5, null, "x", null],
  ]);
  const fillOf = (ref: string) => at("Comparaison", ref).fill;
  expect(["F3", "G3", "E3", "A3"].map(fillOf)).toEqual([
    rgb("old"),
    rgb("new"),
    undefined,
    rgb("new"),
  ]);
  expect(["A4", "G4", "I4"].map(fillOf)).toEqual(Array(3).fill(rgb("added")));
  expect(["A5", "F5", "H5"].map(fillOf)).toEqual(Array(3).fill(rgb("removed")));
  expect(["A6", "F7"].map(fillOf)).toEqual(Array(2).fill(rgb("skipped")));
  expect(["A2", "F2"].map(fillOf)).toEqual([undefined, undefined]);

  expect(XLSX.utils.sheet_to_json(book.Sheets.Modifications ?? {}, { header: 1 })).toEqual([
    ["Ref", "Ligne ancien", "Ligne nouveau", "Colonne", "Ancienne valeur", "Nouvelle valeur"],
    ["A", 2, 3, "Prix", 1.5, 1.75],
  ]);
  expect(at("Modifications", "E2").fill).toBe(rgb("old"));
  expect(at("Modifications", "F2").fill).toBe(rgb("new"));
  expect(at("Clés à vérifier", "C2").v).toBe("5, 6");
  expect(at("Résumé", "B6").v).toBe(1);
  expect(at("Résumé", "B16").v).toBe("Ancienne");
});

test("neutralizes a formula: a text stays the same text, with the quote prefix", async () => {
  const texts = ["=1+1", "+33 6", "-2+3", "@SUM(A1)", "\t=1", "00127"];
  const cells = texts.map((v): OutputCell => ({ cell: { t: "s", v } }));
  const { at, parts } = await open(await single(cells));
  texts.forEach((text, index) => {
    const cell = at("S", XLSX.utils.encode_cell({ r: 0, c: index }));
    expect(cell).toMatchObject({ t: "s", v: text });
    expect(cell.f).toBeUndefined();
  });
  const sheet = parts.get("xl/worksheets/sheet1.xml") ?? "";
  expect(sheet).not.toContain("<f>");
  expect(sheet.match(/<c r="[A-F]1" s="1" t="inlineStr">/g)).toHaveLength(6);
  expect(parts.get("xl/styles.xml")).toContain('quotePrefix="1"');
  expect(needsQuote("Vis =1")).toBe(false);
});

test("keeps types, spaces, markup, control characters and lookalike escapes", async () => {
  const list: Cell[] = [
    { t: "s", v: " <b> & \"q\" 'x'  " },
    { t: "s", v: "a\nb\tc" },
    { t: "s", v: "x\r\u0001_x0041_ _x41" },
    { t: "b", v: true },
    { t: "b", v: false },
    { t: "e", v: "#N/A" },
    { t: "e", v: "#SPILL!" },
    { t: "n", v: 0.1 + 0.2 },
    null,
  ];
  const { data } = await open(await single(list.map((cell) => ({ cell }))));
  const cells = (await readFile(data)).grid().rows[0]?.cells.map((cell) => cell?.v);
  expect(cells).toEqual([
    " <b> & \"q\" 'x'  ",
    "a\nb\tc",
    "x\r\u0001_x0041_ _x41",
    true,
    false,
    "#N/A",
    "#SPILL!",
    0.1 + 0.2,
  ]);
});

test("copies plain number formats and replaces the others", async () => {
  const format = async (z: string) => {
    const { at } = await open(await single([{ cell: { t: "n", v: 0.5, z } }]));
    return at("S", "A1").z;
  };
  expect(await format("#,##0.00")).toBe("#,##0.00");
  expect(await format('#,##0.00\\ "€"')).toBe('#,##0.00\\ "€"');
  expect(await format("dd/mm/yyyy")).toBe("m/d/yy");
  expect(await format("[h]:mm")).toBe("[h]:mm:ss");
  expect(await format('0"<x')).toBe("General");
  expect(await format("0%;[Broken")).toBe("0.00%");
});

test("bounds the number of custom formats", async () => {
  const cells = Array.from({ length: 250 }, (_, i): OutputCell => ({
    cell: { t: "n", v: 1, z: `0"${String(i)}"` },
  }));
  const { parts } = await open(await single(cells));
  expect(parts.get("xl/styles.xml")).toContain('<numFmts count="200">');
});

test("cuts a text that Excel cannot hold, and tells where", async () => {
  const long = "a".repeat(32_768);
  const exact = "b".repeat(32_767);
  const old: Value[][] = [
    ["Ref", "Note", "Ancienne"],
    ["A", long, long],
    ["B", exact, 1],
  ];
  const next: Value[][] = [
    ["Ref", "Note"],
    ["A", "x"],
    ["B", exact],
  ];
  const { at } = await report(old, next);
  expect(at("Comparaison", "D2").v).toBe("A");
  expect(at("Comparaison", "E2").v).toBe("a".repeat(32_761) + " [...]");
  expect(at("Comparaison", "E3").v).toBe(exact);
  expect(at("Résumé", "A15").v).toBe("Textes coupés, marqués [...]");
  expect(at("Résumé", "B15").v).toBe(
    "2 : Ancien fichier, ligne 2, Note ; Ancien fichier, ligne 2, Ancienne",
  );
  expect(at("Résumé", "B17").v).toBe("Ancienne");
});

test("refuses a table that Excel cannot hold", async () => {
  const columns = Array.from({ length: 9000 }, (_, i) => "c" + String(i));
  const wide = (value: number): Value[][] => [
    ["Ref", ...columns],
    ["A", ...columns.map(() => value)],
  ];
  // 9,000 changed columns need 18,000, above 16,384.
  await expect(report(wide(1), wide(2))).rejects.toMatchObject({ code: "tooLarge" });
});

test("writes a long list of duplicate rows and several key columns", async () => {
  const rows: Value[][] = Array.from({ length: 2100 }, () => ["A", "B", 1]);
  const { at } = await report([["Ref", "Shop", "x"], ...rows], [["Ref", "Shop", "x"]], {
    keys: [0, 1],
    uncompared: ["Ancienne version, colonne C"],
  });
  expect(String(at("Clés à vérifier", "D2").v)).toMatch(/^2, 3, .*2001\.\.\.$/);
  expect(at("Résumé", "B3").v).toBe("Ref, Shop");
  expect(at("Résumé", "B19").v).toBe("Ancienne version, colonne C");
});

test("streams a sheet larger than one piece of text", async () => {
  const rows = Array.from({ length: 9000 }, (_, i): OutputCell[] => [{ cell: { t: "n", v: i } }]);
  const blob = await writeWorkbook([{ name: "S", widths: [9], filter: true, rows: () => rows }]);
  const { at, parts } = await open(blob);
  expect(at("S", "A9000").v).toBe(8999);
  expect(parts.get("xl/worksheets/sheet1.xml")).toContain('<autoFilter ref="A1:A9000"/>');
});
