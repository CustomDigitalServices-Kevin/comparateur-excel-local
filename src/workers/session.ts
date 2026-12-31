import { compareTables } from "../core/compare";
import { cutTexts, writeReport } from "../core/export/report";
import { limits } from "../core/limits";
import { CompareError, type Grid, type Side } from "../core/model";
import { readFile } from "../core/read";
import { suggestKey } from "../core/suggest";
import { buildTable, type Pairing, pairColumns, type Table } from "../core/table";
import type { ExportTexts, Failure, PairingInfo, Request, Response, SideInfo } from "./protocol";
import { pageOf, reportOf, type Result, tableInfo } from "./view";

type Reply = Response extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;
type Configure = Extract<Request, { type: "configure" }>;
type Compare = Extract<Request, { type: "compare" }>;

interface Source {
  file: File;
  sheets: string[];
  sheet: string | null;
  grid: Grid | null;
  table: Table | null;
}

function describe(error: unknown): Failure {
  if (error instanceof CompareError) {
    if (error.code === "corrupt" || error.code === "memory") console.error(error);
    return { code: error.code, details: error.details.slice(0, 5) };
  }
  console.error(error);
  if (error instanceof RangeError) return { code: "memory", details: [] };
  const unreadable =
    error instanceof DOMException && ["NotFoundError", "NotReadableError"].includes(error.name);
  return { code: unreadable ? "changed" : "internal", details: [] };
}

/** The bytes are read again for each sheet: an open workbook costs far more memory. */
async function load(source: Source, sheet?: string) {
  source.grid = null;
  source.table = null;
  if (source.file.size > limits.size) throw new CompareError("size", [String(source.file.size)]);
  const book = await readFile(await source.file.arrayBuffer());
  source.sheets = book.sheets;
  source.sheet = sheet ?? book.first;
  source.grid = book.grid(sheet);
  source.table = buildTable(source.grid);
}

/** State of the two open files. */
class Session {
  private readonly sources: Record<Side, Source | null> = { old: null, new: null };
  private pairing: Pairing | null = null;
  private result: Result | null = null;
  private suggested: number[] = [];
  /** Names of the key columns chosen by the user, empty while the suggestion is kept. */
  private chosen: string[] = [];

  private pair(): PairingInfo | null {
    const { old, new: next } = this.sources;
    if (!old?.table || !next?.table) return null;
    const pairing = pairColumns(old.table, next.table);
    this.pairing = pairing;
    const shared = pairing.shared.map(({ name }) => name);
    const suggested = suggestKey(old.table, next.table, pairing);
    this.suggested = suggested;
    const lower = shared.map((name) => name.toLowerCase());
    const kept = this.chosen.map((name) => lower.indexOf(name)).filter((index) => index >= 0);
    return {
      shared,
      removed: pairing.removed.map(({ name }) => name),
      added: pairing.added.map(({ name }) => name),
      renamed: pairing.renamed,
      suggested,
      keys: kept.length ? kept : suggested,
    };
  }

  private async prepare(side: Side, source: Source, work: () => Promise<void>): Promise<Reply> {
    this.pairing = null;
    this.result = null;
    let error: Failure | null = null;
    try {
      await work();
    } catch (reason) {
      source.table = null;
      error = describe(reason);
    }
    const { file, sheets, sheet, grid, table } = source;
    const info: SideInfo = {
      name: file.name,
      sheets,
      sheet,
      table: table && grid && tableInfo(table, grid),
      error,
    };
    return { type: "side", side, info, pairing: this.pair() };
  }

  private open(side: Side, file: File) {
    const source = { file, sheets: [], sheet: null, grid: null, table: null };
    this.sources[side] = source;
    return this.prepare(side, source, () => load(source));
  }

  private configure({ side, sheet, headerLine }: Configure) {
    const source = this.sources[side];
    if (!source) throw new CompareError("empty");
    return this.prepare(side, source, async () => {
      if (sheet !== undefined) await load(source, sheet);
      else if (source.grid) source.table = buildTable(source.grid, headerLine);
    });
  }

  private compare({ keys, options }: Compare): Reply {
    const { pairing } = this;
    const { old, new: next } = this.sources;
    this.result = null;
    if (!old?.table || !next?.table || !pairing) throw new CompareError("empty");
    const comparison = compareTables(old.table, next.table, pairing, keys, options);
    this.result = { comparison, pairing, keys, options, old: old.table, new: next.table };
    const isSuggested = keys.join() === this.suggested.join();
    this.chosen = isSuggested
      ? []
      : keys.flatMap((key) => pairing.shared[key]?.name.toLowerCase() ?? []);
    return { type: "report", report: reportOf(this.result) };
  }

  private async save(result: Result, texts: ExportTexts): Promise<Reply> {
    const { comparison, pairing, keys } = result;
    const input = { comparison, pairing, keys, ...texts };
    const data = await writeReport(input);
    return { type: "download", name: texts.name + ".xlsx", data, cut: cutTexts(input) };
  }

  private handle(request: Request): Reply | Promise<Reply> {
    if (request.type === "open") return this.open(request.side, request.file);
    if (request.type === "configure") return this.configure(request);
    if (request.type === "compare") return this.compare(request);
    if (!this.result) throw new CompareError("empty");
    if (request.type === "export") return this.save(this.result, request.texts);
    return { type: "page", page: pageOf(this.result, request.filter, request.page) };
  }

  async answer(request: Request): Promise<Reply> {
    try {
      return await this.handle(request);
    } catch (error) {
      return { type: "error", failure: describe(error) };
    }
  }
}

/** Requests are handled one after the other. */
export function createSession(reply: (response: Response) => void) {
  const session = new Session();
  let queue = Promise.resolve();
  return (request: Request) => {
    queue = queue.then(async () => {
      reply({ ...(await session.answer(request)), id: request.id });
    });
    return queue;
  };
}
