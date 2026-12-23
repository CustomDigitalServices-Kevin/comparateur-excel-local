// Time the built tool in Chromium on two workbooks. Start `npm run serve:dist` first.
// Usage: node scripts/measure.mjs [rows] [columns]
import { chromium } from "@playwright/test";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import * as XLSX from "xlsx";
import tool from "../tool.json" with { type: "json" };

const rows = Number(process.argv[2] ?? 50_000);
const columns = Number(process.argv[3] ?? 20);
const url = `http://127.0.0.1:${tool.port}/outils/${tool.slug}/app/?lang=fr`;

/** One third of numbers, texts and dates. The new file is reversed, with 1 % of rows changed. */
function table(changed) {
  const lines = [];
  for (let r = 0; r < rows; r++) {
    const line = ["R" + r];
    for (let c = 1; c < columns; c++) {
      const v = (r * 31 + c * 17) % 9973;
      if (c % 3 === 0) line.push({ t: "n", v: 45_000 + (v % 900), z: "dd/mm/yyyy" });
      else line.push(c % 3 === 1 ? v / 4 : "Article " + v);
    }
    if (changed && r % 100 === 0) line[1] = -1;
    lines.push(line);
  }
  if (changed) lines.reverse();
  return [Array.from({ length: columns }, (_, c) => "Colonne " + c), ...lines];
}

function save(name, changed) {
  const sheet = XLSX.utils.aoa_to_sheet(table(changed), { dense: true });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  const path = join(folder, name);
  const options = { type: "buffer", bookType: "xlsx", compression: true };
  writeFileSync(path, XLSX.write(book, options));
  return path;
}

/** Longest time during which the page could not answer. */
async function watch(page) {
  await page.evaluate(() => {
    let previous = globalThis.performance.now();
    globalThis.longest = 0;
    const tick = () => {
      const now = globalThis.performance.now();
      globalThis.longest = Math.max(globalThis.longest, now - previous);
      previous = now;
      setTimeout(tick, 1);
    };
    tick();
  });
}

const seconds = (start) => Math.round((performance.now() - start) / 100) / 10;
const folder = mkdtempSync(join(tmpdir(), "comparateur-"));
const browser = await chromium.launch();
try {
  const paths = { old: save("old.xlsx", false), new: save("new.xlsx", true) };
  const page = await browser.newPage();
  page.setDefaultTimeout(120_000);
  await page.goto(url);
  await watch(page);
  let start = performance.now();
  await page.getByTestId("file-old").setInputFiles(paths.old);
  await page.getByTestId("info-old").waitFor();
  const oldFile = seconds(start);
  start = performance.now();
  await page.getByTestId("file-new").setInputFiles(paths.new);
  await page.getByTestId("result").waitFor();
  const newFileAndComparison = seconds(start);
  const modified = await page.getByTestId("filter-modified").locator("b").textContent();
  const idle = page.locator('[data-testid="status"][data-busy="false"]');
  start = performance.now();
  await page.getByTestId("option-ignoreCase").check();
  await idle.waitFor({ state: "attached" });
  const newRules = seconds(start);
  start = performance.now();
  const download = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const exported = await (await download).path();
  const exportTime = seconds(start);
  const blockedMs = Math.round(await page.evaluate(() => globalThis.longest));
  const mb = (path) => Math.round(statSync(path).size / 1e5) / 10;
  console.log({
    ...{ rows, columns, fileMb: mb(paths.old), modified, oldFile, newFileAndComparison },
    ...{ newRules, exportTime, exportMb: mb(exported), blockedMs },
  });
} finally {
  await browser.close();
  rmSync(folder, { recursive: true });
}
