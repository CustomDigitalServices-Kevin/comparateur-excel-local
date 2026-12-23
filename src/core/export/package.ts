import { escapeXml, Styles } from "./styles";
import { type Sheet, sheetXml } from "./sheet";
import { type Entry, zip } from "./zip";

const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const packages = "http://schemas.openxmlformats.org/package/2006";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const media = "application/vnd.openxmlformats-officedocument.spreadsheetml";
export const xlsxType = media + ".sheet";

function relationships(targets: [type: string, target: string][]) {
  const items = targets.map(
    ([type, target], index) =>
      `<Relationship Id="rId${String(index + 1)}" Type="${office}/${type}" Target="${target}"/>`,
  );
  return `${head}<Relationships xmlns="${packages}/relationships">${items.join("")}</Relationships>`;
}

function contentTypes(sheets: Sheet[]) {
  const part = (name: string, type: string) =>
    `<Override PartName="/xl/${name}.xml" ContentType="${media}.${type}+xml"/>`;
  return (
    `${head}<Types xmlns="${packages}/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    part("workbook", "sheet.main") +
    sheets.map((_, i) => part("worksheets/sheet" + String(i + 1), "worksheet")).join("") +
    part("styles", "styles") +
    "</Types>"
  );
}

function workbookXml(sheets: Sheet[]) {
  const items = sheets.map(({ name }, index) => {
    const id = String(index + 1);
    return `<sheet name="${escapeXml(name)}" sheetId="${id}" r:id="rId${id}"/>`;
  });
  return (
    `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${office}">` +
    `<bookViews><workbookView/></bookViews><sheets>${items.join("")}</sheets></workbook>`
  );
}

/** SheetJS Community writes no colors, so the package is written here. */
export function writeWorkbook(sheets: Sheet[]) {
  const styles = new Styles();
  const text = (name: string, content: () => string): Entry => ({
    name,
    content: () => [content()],
  });
  const files = sheets.map((_, i) => "worksheets/sheet" + String(i + 1) + ".xml");
  const links = files.map((file): [string, string] => ["worksheet", file]);
  const entries: Entry[] = [
    text("[Content_Types].xml", () => contentTypes(sheets)),
    text("_rels/.rels", () => relationships([["officeDocument", "xl/workbook.xml"]])),
    text("xl/workbook.xml", () => workbookXml(sheets)),
    text("xl/_rels/workbook.xml.rels", () => relationships([...links, ["styles", "styles.xml"]])),
    ...sheets.map((sheet, i) => ({
      name: "xl/" + (files[i] ?? ""),
      content: () => sheetXml(sheet, styles),
    })),
    // Last: the sheets above register the styles that they use.
    text("xl/styles.xml", () => styles.xml()),
  ];
  return zip(entries, xlsxType);
}
