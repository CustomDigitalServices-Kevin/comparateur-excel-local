import { expect, type Page, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { type BookType, type CellObject, read, utils, write } from "xlsx";
import { en } from "../src/i18n/en";
import { fr } from "../src/i18n/fr";
import { accessible, fits, openApp } from "./helpers";

type Rows = (string | number | boolean | null)[][];

function workbook(sheets: Record<string, Rows>, bookType: BookType = "xlsx") {
  const book = utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    utils.book_append_sheet(book, utils.aoa_to_sheet(rows), name);
  }
  return Buffer.from(write(book, { type: "buffer", bookType }) as Uint8Array);
}

async function idle(page: Page) {
  await expect(page.getByTestId("status")).toHaveAttribute("data-busy", "false");
}

async function load(page: Page, side: "old" | "new", name: string, buffer: Buffer) {
  const file = { name, mimeType: "application/octet-stream", buffer };
  await page.getByTestId("file-" + side).setInputFiles(file);
  await expect(page.getByTestId("name-" + side)).toHaveText(name);
  await idle(page);
}

async function counters(page: Page) {
  const list: number[] = [];
  for (const id of ["modified", "added", "removed", "unchanged"]) {
    list.push(
      Number(
        await page
          .getByTestId("filter-" + id)
          .locator("b")
          .textContent(),
      ),
    );
  }
  return list;
}

const cases = {
  fr: {
    messages: fr,
    file: "comparaison-tarif-2026.xlsx",
    // VIS-001 is row 2 of the old list and row 4 of the new one.
    changed: ["VIS-001", "Stock", "340", "310", "Prix HT", "12,50", "13.10"],
  },
  en: {
    messages: en,
    file: "comparison-prices-2026.xlsx",
    changed: ["SCR-001", "Stock", "340", "310", "Net price", "12.50", "13.1"],
  },
} as const;

for (const language of ["fr", "en"] as const) {
  const { messages, file, changed } = cases[language];
  const labels = messages.workbook;

  test(
    "FICHE: compares the example and exports the colored workbook, " + language,
    async ({ page }, info) => {
      await openApp(page, language);
      await page.getByTestId("example").focus();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("result")).toBeVisible();
      await idle(page);
      expect(await counters(page)).toEqual([3, 1, 1, 2]);
      await expect(page.getByTestId("filter-all").locator("b")).toHaveText("5");
      const row = page
        .getByTestId("differences")
        .locator("tbody tr")
        .filter({ hasText: changed[0] });
      for (const text of changed) await expect(row).toContainText(text);
      // One duplicate key: row 7 of the old file, rows 8 and 9 of the new one.
      await expect(page.getByTestId("conflicts")).toContainText(labels.status.duplicate);
      await expect(page.getByTestId("conflicts").locator("dd")).toHaveText(["7", "8, 9"]);
      await expect(page.getByTestId("columns-added")).toBeVisible();
      await expect(page.getByTestId("columns-removed")).toBeVisible();
      await accessible(page);
      await fits(page);
      await page.screenshot({ path: info.outputPath(language + ".png"), fullPage: true });

      const event = page.waitForEvent("download");
      await page.getByTestId("export").focus();
      await page.keyboard.press("Enter");
      const download = await event;
      expect(download.suggestedFilename()).toBe(file);
      await expect(page.getByTestId("status")).toContainText(file);
      await download.saveAs(info.outputPath(file));
      const book = read(await readFile(await download.path()), { cellStyles: true });
      expect(book.SheetNames).toEqual(Object.values(labels.sheets));
      const sheet = book.Sheets[labels.sheets.changes] ?? {};
      const line = utils
        .sheet_to_json<(string | number)[]>(sheet, { header: 1 })
        .findIndex((cells) => cells[0] === changed[0] && cells[3] === "Stock");
      const color = (column: string) => {
        const cell = sheet[column + String(line + 1)] as CellObject;
        return [cell.v, (cell.s as { fgColor?: { rgb?: string } }).fgColor?.rgb];
      };
      expect([color("E"), color("F")]).toEqual([
        ["340", "FCE4D6"],
        ["310", "FFEB9C"],
      ]);
    },
  );
}

test("filters, pages and changes the rules on two workbooks", async ({ page }) => {
  const line = (i: number, price: number) => ["R" + String(i), "Shop " + String(i % 2), price];
  const list = Array.from({ length: 60 }, (_, i) => i);
  const header = ["Ref", "Shop", "Price"];
  await openApp(page, "en");
  await load(
    page,
    "old",
    "old.xls",
    workbook({ Notes: [["Only a note"]], Data: [header, ...list.map((i) => line(i, i))] }, "biff8"),
  );
  await expect(page.getByTestId("result")).toHaveCount(0);
  await load(
    page,
    "new",
    "new.xlsx",
    workbook({ Data: [header, ...list.map((i) => line(i, i + 1)).reverse(), ["r5", "Shop 1", 5]] }),
  );
  // The first sheet of the old workbook shares no column with the new one.
  await expect(page.getByTestId("no-shared")).toBeVisible();
  await page.getByTestId("sheet-old").selectOption("Data");
  await expect(page.getByTestId("result")).toBeVisible();
  await idle(page);
  expect(await counters(page)).toEqual([60, 1, 0, 0]);
  await expect(page.getByTestId("page")).toHaveText("Page 1 of 3");
  await page.getByTestId("next").click();
  await page.getByTestId("next").click();
  await expect(page.getByTestId("differences").locator("tbody tr")).toHaveCount(11);
  await expect(page.getByTestId("next")).toBeDisabled();
  await page.getByTestId("filter-removed").click();
  await expect(page.getByTestId("nothing")).toBeVisible();
  // R5 and r5 become the same key: a duplicate, never paired.
  await page.getByTestId("option-ignoreCase").check();
  await idle(page);
  expect(await counters(page)).toEqual([59, 0, 0, 0]);
  await expect(page.getByTestId("conflicts")).toContainText("Duplicate key");
  await page.getByTestId("add-key").click();
  await expect(page.getByTestId("key-1")).toBeVisible();
  await page.getByTestId("remove-key-0").click();
  await idle(page);
  await expect(page.getByTestId("key-0")).toHaveValue("1");
  expect(await counters(page)).toEqual([0, 0, 0, 0]);
});

test("explains an unreadable file and a wrong header row", async ({ page }) => {
  await openApp(page, "fr");
  await load(page, "old", "page.xls", Buffer.from("<html><table></table></html>"));
  await expect(page.getByTestId("error-old")).toContainText("enregistrez-le au format XLSX");
  await load(page, "old", "a.csv", Buffer.from("Titre;\n\nRef;Prix\nA;1"));
  await expect(page.getByTestId("header-old")).toHaveValue("3");
  await page.getByTestId("header-old").fill("2");
  await page.getByTestId("header-old").press("Enter");
  await expect(page.getByTestId("error-old")).toContainText("La ligne 2 est vide");
  await accessible(page);
  await page.getByTestId("header-old").fill("3");
  await page.getByTestId("header-old").press("Enter");
  await expect(page.getByTestId("info-old")).toContainText("Lignes : 1. Colonnes : 2.");
});

test("stacks the differences as cards at 320 px, without sideways scrolling", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openApp(page, "fr");
  await page.getByTestId("example").click();
  await expect(page.getByTestId("result")).toBeVisible();
  await idle(page);
  await fits(page);
  const table = page.getByTestId("differences");
  expect(await table.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  expect(
    await table
      .locator("tbody tr")
      .first()
      .evaluate((node) => getComputedStyle(node).display),
  ).toBe("block");
  await accessible(page);
  await page.screenshot({ path: info.outputPath("320.png"), fullPage: true });
});

const csv = (...lines: string[]) => Buffer.from(lines.join("\r\n"));

test("asks how to read a doubtful number and date, and applies the answer", async ({ page }) => {
  await openApp(page, "fr");
  const date = (v: number) => ({ t: "n", v, z: "dd/mm/yyyy" }) as unknown as number;
  await load(
    page,
    "old",
    "a.xlsx",
    workbook({
      D: [
        ["Ref", "Poids", "Date"],
        ["A", 1.234, date(46024)],
        ["B", 2.5, date(46055)],
      ],
    }),
  );
  await load(
    page,
    "new",
    "b.csv",
    csv("Ref;Poids;Date", "A;1,234;02/01/2026", "B;2,500;02/02/2026"),
  );
  expect(await counters(page)).toEqual([2, 0, 0, 0]);
  await accessible(page);
  await fits(page);
  await page.getByTestId("reading-decimal").selectOption("comma");
  await idle(page);
  await page.getByTestId("reading-order").selectOption("DMY");
  await idle(page);
  expect(await counters(page)).toEqual([0, 0, 0, 2]);
  await expect(page.getByTestId("nothing")).toHaveText(fr.result.identical);
  // The other readings give real differences again.
  await page.getByTestId("reading-decimal").selectOption("point");
  await idle(page);
  expect(await counters(page)).toEqual([2, 0, 0, 0]);
});

test("announces what counts as unchanged although it is written differently", async ({ page }) => {
  await openApp(page, "fr");
  await load(page, "old", "a.csv", csv("App;Version", "A;1.1", "B;2.0"));
  await load(page, "new", "b.csv", csv("App;Version", "A;1.10", "B;2.0"));
  expect(await counters(page)).toEqual([0, 0, 0, 2]);
  await expect(page.getByTestId("rewritten")).toContainText("Version : 1.1 → 1.10");
  await accessible(page);
  await page.getByTestId("option-readText").uncheck();
  await idle(page);
  expect(await counters(page)).toEqual([1, 0, 0, 1]);
  await expect(page.getByTestId("rewritten")).toHaveCount(0);
});

test("shows invisible characters, a weak key and the rows left out", async ({ page }) => {
  await openApp(page, "en");
  await load(page, "old", "a.csv", csv("Ref,Name", "A,x y", "B,z"));
  await load(page, "new", "b.csv", csv("Ref,Name", "A,x\u00a0y", "B,z"));
  await expect(page.getByTestId("differences")).toContainText("x[U+00A0]y");
  await load(page, "new", "c.csv", csv("Ref,Name", "D,x y", "E,z", "F,w"));
  await page.getByTestId("key-0").selectOption("0");
  await idle(page);
  await expect(page.getByTestId("weak-key")).toContainText("0 rows out of 2");
  await load(page, "old", "d.csv", csv("Ref,Name", "D,1", "D,2", "E,3"));
  await load(page, "new", "e.csv", csv("Ref,Name", "D,1", "D,2", "E,3"));
  await page.getByTestId("key-0").selectOption("0");
  await idle(page);
  await expect(page.getByTestId("nothing")).toHaveText(en.result.identicalButSkipped);
});

test("suggests a key of two columns", async ({ page }) => {
  await openApp(page, "en");
  const rows = (change: number) =>
    Array.from({ length: 24 }, (_, i) =>
      [
        "S" + String(i % 4),
        "2025-0" + String((i >> 2) + 1),
        String(100 + i + (i % 5 ? 0 : change)),
      ].join(","),
    );
  await load(page, "old", "a.csv", csv("Shop,Month,Sales", ...rows(0)));
  await load(page, "new", "b.csv", csv("Shop,Month,Sales", ...rows(1000).reverse()));
  await expect(page.getByTestId("key-1")).toHaveValue("1");
  expect(await counters(page)).toEqual([5, 0, 0, 19]);
});

test("a remark beside a row hides nothing, and rows left above the headers are announced", async ({
  page,
}) => {
  await openApp(page, "fr");
  const table = (price: string) =>
    csv("Ref;Nom;Prix", "A1;Vis;" + price, "A2;Clou;2", "A3;Ecrou;3;à revoir", "A4;Ro;4");
  await load(page, "old", "a.csv", table("1"));
  await load(page, "new", "b.csv", table("99"));
  expect(await counters(page)).toEqual([1, 0, 0, 3]);
  await page.getByTestId("header-old").fill("3");
  await page.getByTestId("header-old").press("Enter");
  await idle(page);
  await page.getByTestId("header-new").fill("3");
  await page.getByTestId("header-new").press("Enter");
  await idle(page);
  // The change is above the header now: the page must not let it go unnoticed.
  await expect(page.getByTestId("nothing")).toBeVisible();
  await expect(page.getByTestId("above")).toContainText(
    "Ancienne version, lignes 1 à 2 au-dessus des en-têtes",
  );
  await accessible(page);
  await fits(page);
});
