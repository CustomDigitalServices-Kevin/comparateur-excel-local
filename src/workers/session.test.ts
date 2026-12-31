import { afterEach, expect, test, vi } from "vitest";
import { defaultOptions } from "../core/canonical";
import type { Side } from "../core/model";
import { readFile } from "../core/read";
import { fr } from "../i18n/fr";
import { sheetFile } from "../test/files";
import { exampleFiles } from "../ui/example";
import type { Request, Response } from "./protocol";
import { createSession } from "./session";

type Body<T> = T extends { id: number } ? Omit<T, "id"> : never;

function start() {
  const replies: Response[] = [];
  const handle = createSession((response) => replies.push(response));
  let id = 0;
  return async <T extends Response["type"]>(body: Body<Request>, type: T) => {
    await handle({ ...body, id: ++id });
    const reply = replies.at(-1);
    if (reply?.type !== type) throw new Error("Unexpected reply " + JSON.stringify(reply));
    expect(reply.id).toBe(id);
    return reply as Extract<Response, { type: T }>;
  };
}
const options = defaultOptions;

afterEach(() => {
  vi.restoreAllMocks();
});

for (const language of ["fr", "en"] as const) {
  test(
    "the example shows every status, both column changes and a duplicate, " + language,
    async () => {
      const send = start();
      const files = exampleFiles(language);
      expect(
        (await send({ type: "open", side: "old", file: files.old }, "side")).pairing,
      ).toBeNull();
      const { pairing } = await send({ type: "open", side: "new", file: files.new }, "side");
      expect(pairing).toMatchObject({
        suggested: [0],
        removed: [expect.any(String)],
        added: [expect.any(String)],
      });
      expect(pairing?.shared).toHaveLength(5);
      const { report } = await send({ type: "compare", keys: [0], options }, "report");
      // Counted by hand on the two lists: VIS-001 (stock, price, date), ECR-020 (stock), BOU-010 (name).
      expect(report).toMatchObject({
        counts: { modified: 3, added: 1, removed: 1, unchanged: 2 },
        changedCells: 5,
        skipped: { old: 1, new: 2 },
        rows: { old: 7, new: 8 },
        conflictCount: 1,
        conflicts: [{ kind: "duplicate", old: { lines: [7] }, new: { lines: [8, 9] } }],
      });
      const added = await send({ type: "page", filter: "added", page: 9 }, "page");
      expect(added.page).toMatchObject({
        page: 0,
        pages: 1,
        items: [{ oldLine: null, newLine: 6 }],
      });
      expect(added.page.items[0]?.values).toHaveLength(5);
    },
  );
}

test("changes the sheet and the header row, and keeps the sheets after an error", async () => {
  const send = start();
  const data = sheetFile({ Void: [], Data: [["Title"], ["Ref", "x"], ["A", 1]] });
  const file = new File([data], "a.xlsx");
  const first = await send({ type: "open", side: "old", file }, "side");
  expect(first.info).toMatchObject({
    sheets: ["Void", "Data"],
    table: null,
    error: { code: "emptySheet" },
  });
  const second = await send({ type: "configure", side: "old", sheet: "Data" }, "side");
  expect(second.info).toMatchObject({
    sheet: "Data",
    table: { headerLine: 2, rows: 1 },
    error: null,
  });
  const third = await send({ type: "configure", side: "old", headerLine: 7 }, "side");
  expect(third.info).toMatchObject({ table: null, error: { code: "header", details: ["7"] } });
  const fourth = await send({ type: "configure", side: "old", headerLine: 1 }, "side");
  expect(fourth.info.table).toMatchObject({ headerLine: 1, rows: 2, columns: 1, unnamed: ["B"] });
});

test("keeps the key columns that the user chose when a file changes", async () => {
  const send = start();
  const open = (side: Side, text: string) =>
    send({ type: "open", side, file: new File([text], "f.csv") }, "side");
  await open("old", "Ref;Shop;Name\n1;a;x\n2;b;y");
  const first = await open("new", "Ref;Shop;Name\n1;a;x\n2;b;y");
  expect(first.pairing?.keys).toEqual([0]);
  await send({ type: "compare", keys: [1, 2], options }, "report");
  expect((await open("new", "NAME;Ref;Shop\nx;1;a\ny;2;b")).pairing?.keys).toEqual([2, 0]);
  // A key that disappeared is dropped, and the suggestion comes back when none is left.
  expect((await open("new", "Ref;Shop\n1;a\n2;b")).pairing?.keys).toEqual([1]);
  expect((await open("new", "Ref\n1\n2")).pairing?.keys).toEqual([0]);
  // The suggestion itself is not a choice: a better one replaces it.
  await open("new", "Ref;Shop;Name\n1;a;x\n2;b;y");
  await send({ type: "compare", keys: [0], options }, "report");
  await open("old", "Ref;Shop;Name\n8;a;x\n9;b;y");
  expect((await open("old", "Ref;Shop;Name\n8;a;x\n9;b;y")).pairing?.keys).toEqual([1]);
});

test("pages, cuts long extracts and lists the hidden columns", async () => {
  const send = start();
  const wide = Array.from({ length: 10 }, (_, i) => "c" + String(i));
  const lines = (value: string) =>
    [
      ["Ref", ...wide],
      ...Array.from({ length: 60 }, (_, i) => ["R" + String(i), ...wide.map(() => value)]),
    ]
      .map((row) => row.join(";"))
      .join("\n");
  const open = (side: Side, text: string) =>
    send({ type: "open", side, file: new File([text], "f.csv") }, "side");
  await open("old", lines("a"));
  await open("new", lines("b".repeat(400)));
  const { report } = await send({ type: "compare", keys: [0], options }, "report");
  expect(report.page).toMatchObject({ page: 0, pages: 3 });
  expect(report.page.items[0]?.changes[0]?.new?.v).toBe("b".repeat(300) + "...");
  // Two long texts are cut where they begin to differ.
  await open("old", lines("b".repeat(400) + "c"));
  await open("new", lines("b".repeat(400) + "d"));
  const late = await send({ type: "compare", keys: [0], options }, "report");
  const tail = "..." + "b".repeat(40);
  expect(late.report.page.items[0]?.changes[0]).toMatchObject({
    old: { v: tail + "c" },
    new: { v: tail + "d" },
  });
  await open("old", lines("a"));
  await open("new", lines("b".repeat(400)));
  await send({ type: "compare", keys: [0], options }, "report");
  const last = await send({ type: "page", filter: "modified", page: 2 }, "page");
  expect(last.page.items).toHaveLength(10);
  await open("old", "Ref\nzz");
  await send({ type: "compare", keys: [0], options }, "report");
  const added = await send({ type: "page", filter: "added", page: 0 }, "page");
  expect(added.page.items[0]).toMatchObject({ hidden: 4 });
});

test("exports the compared tables, and refuses to work before a comparison", async () => {
  const send = start();
  const texts = {
    labels: fr.workbook,
    sources: { old: "a", new: "b" },
    options: "",
    uncompared: [],
    name: "comparaison-b",
  };
  const bodies: Body<Request>[] = [
    { type: "compare", keys: [0], options },
    { type: "page", filter: "all", page: 0 },
    { type: "export", texts },
    { type: "configure", side: "old", headerLine: 1 },
  ];
  for (const body of bodies) {
    expect((await send(body, "error")).failure.code).toBe("empty");
  }
  const files = exampleFiles("fr");
  await send({ type: "open", side: "old", file: files.old }, "side");
  await send({ type: "open", side: "new", file: files.new }, "side");
  await send({ type: "compare", keys: [0], options }, "report");
  const { name, data, cut } = await send({ type: "export", texts }, "download");
  expect(cut).toBeNull();
  expect(name).toBe("comparaison-b.xlsx");
  expect((await readFile(await data.arrayBuffer())).sheets).toHaveLength(4);
  const long = new File(["Ref;X\nA;" + "x".repeat(40_000)], "a.csv");
  await send({ type: "open", side: "old", file: long }, "side");
  await send({ type: "open", side: "new", file: new File(["Ref;X\nA;y"], "b.csv") }, "side");
  await send({ type: "compare", keys: [0], options }, "report");
  expect((await send({ type: "export", texts }, "download")).cut).toBe(
    "1 : Ancien fichier, ligne 2, X",
  );
});

test("names the cause of an unreadable file", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const send = start();
  for (const [error, code] of [
    [new DOMException("gone", "NotReadableError"), "changed"],
    [new RangeError("allocation"), "memory"],
    [new Error("other"), "internal"],
  ] as const) {
    const file = new File(["a"], "a.csv");
    vi.spyOn(file, "arrayBuffer").mockRejectedValue(error);
    expect((await send({ type: "open", side: "old", file }, "side")).info.error?.code).toBe(code);
  }
  const large = new File(["a"], "a.csv");
  Object.defineProperty(large, "size", { value: 40 * 1024 * 1024 });
  expect((await send({ type: "open", side: "old", file: large }, "side")).info.error?.code).toBe(
    "size",
  );
});
