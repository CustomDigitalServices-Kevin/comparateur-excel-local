// Windows with Excel only. Export a workbook from the built tool, open it in the real Excel and
// read the values and colors back. Start `npm run serve:dist` first.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";
import tool from "../tool.json" with { type: "json" };

const url = `http://127.0.0.1:${tool.port}/outils/${tool.slug}/app/?lang=fr`;
const date = (v) => ({ t: "n", v, z: "dd/mm/yyyy" });
const euro = (v) => ({ t: "n", v, z: '#,##0.00\\ "€"' });
const header = ["Ref", "Texte", "Prix", "Date"];
const old = [
  header,
  ["00127", "=1+1", euro(12.5), date(46016)],
  ["B", " bord ", euro(2), date(46017)],
  ["C", "a", euro(3), date(46018)],
  ["D", "x", euro(4), date(46019)],
  ["D", "y", euro(5), date(46020)],
];
const next = [
  header,
  ["E", "<é & \u0001>", euro(6), { t: "e", v: 42 }],
  ["C", "a", euro(3), date(46018)],
  ["00127", '=HYPERLINK("http://x")', euro(1234.5), date(46023)],
];

function workbook(rows) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Data");
  return Buffer.from(XLSX.write(book, { type: "buffer", bookType: "xlsx" }));
}

async function exportTo(path) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url);
    for (const [side, rows] of Object.entries({ old, new: next })) {
      const file = { name: side + ".xlsx", mimeType: "", buffer: workbook(rows) };
      await page.getByTestId("file-" + side).setInputFiles(file);
      await page.getByTestId("name-" + side).waitFor();
    }
    await page.getByTestId("result").waitFor();
    const download = page.waitForEvent("download");
    await page.getByTestId("export").click();
    await (await download).saveAs(path);
  } finally {
    await browser.close();
  }
}

const folder = mkdtempSync(join(tmpdir(), "comparateur-"));
try {
  const path = join(folder, "export.xlsx");
  await exportTo(path);
  const script = fileURLToPath(new URL("read-excel.ps1", import.meta.url));
  const command = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Path", path];
  const json = execFileSync("powershell", command, { encoding: "utf8", timeout: 60_000 });
  const cells = new Map(JSON.parse(json).map((cell) => [cell.sheet + "!" + cell.ref, cell]));
  const check = (ref, expected) => {
    const { value, fill, formula, prefix } = cells.get(ref) ?? {};
    const actual = { value, fill, formula, prefix };
    console.log(ref, JSON.stringify(actual), cells.get(ref)?.text);
    for (const [key, wanted] of Object.entries(expected)) assert.equal(actual[key], wanted, ref);
  };
  // Rows of "Comparaison": E added, C unchanged, 00127 modified, B removed, then D twice.
  const [before, after, green, red, grey] = ["FCE4D6", "FFEB9C", "C6EFCE", "FFC7CE", "D9D9D9"];
  check("Comparaison!A2", { value: "Ajoutée", fill: green });
  check("Comparaison!F2", { value: "<é & \u0001>", fill: green });
  check("Comparaison!A3", { value: "Inchangée", fill: "" });
  check("Comparaison!A4", { value: "Modifiée", fill: after });
  check("Comparaison!D4", { value: "00127", fill: "", prefix: "'" });
  check("Comparaison!E4", { value: "=1+1", fill: before, formula: false, prefix: "'" });
  check("Comparaison!F4", { value: '=HYPERLINK("http://x")', fill: after, formula: false });
  check("Comparaison!G4", { value: 12.5, fill: before });
  check("Comparaison!H4", { value: 1234.5, fill: after });
  check("Comparaison!I4", { value: 46016, fill: before });
  check("Comparaison!J4", { value: 46023, fill: after });
  check("Comparaison!E5", { value: " bord ", fill: red });
  check("Comparaison!A6", { value: "Clé en double", fill: grey });
  check("Modifications!E3", { value: 12.5, fill: before });
  check("Modifications!F3", { value: 1234.5, fill: after });
  check("Clés à vérifier!C2", { value: "5, 6" });
  check("Résumé!B6", { value: 1 });
  console.log(cells.size + " cells read in Excel, all checks passed");
} finally {
  rmSync(folder, { recursive: true });
}
