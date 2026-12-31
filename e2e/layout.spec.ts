import { expect, test } from "@playwright/test";
import { utils, write } from "xlsx";
import { accessible, counters, csv, fits, idle, load, openApp } from "./helpers";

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

test("a family merged beside several rows is compared on each of them", async ({ page }) => {
  await openApp(page, "fr");
  const book = (second: string) => {
    const sheet = utils.aoa_to_sheet([
      ["Réf", "Famille", "Prix"],
      ["P1", "Visserie", 1],
      ["P2", second === "Colles" ? second : null, 2],
      ["P3", second === "Colles" ? null : "Colles", 3],
    ]);
    sheet["!merges"] = [utils.decode_range(second === "Colles" ? "B3:B4" : "B2:B3")];
    const file = utils.book_new(sheet, "Tarif");
    utils.book_append_sheet(file, utils.aoa_to_sheet([["x"]]), "Notes");
    return Buffer.from(write(file, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
  };
  await load(page, "old", "a.xlsx", book("Visserie"));
  await load(page, "new", "b.xlsx", book("Colles"));
  expect(await counters(page)).toEqual([1, 0, 0, 2]);
  await expect(page.getByTestId("differences")).toContainText("Visserie");
  await expect(page.getByTestId("info-old")).toContainText("Cellules fusionnées");
  await load(page, "new", "b.xlsx", book("Visserie"));
  await expect(page.getByTestId("nothing")).toContainText("feuilles choisies");
});
