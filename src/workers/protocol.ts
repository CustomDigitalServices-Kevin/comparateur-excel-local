import type { Options } from "../core/canonical";
import type { Comparison, Conflict, Status } from "../core/compare";
import type { Labels } from "../core/export/report";
import type { Cell, Encoding, ErrorCode, Separator, Side } from "../core/model";

export const pageSize = 25;
export const shownConflicts = 50;
/** Values listed for a row that is added, removed or unchanged. */
export const shownValues = 6;

export type Filter = "all" | Status;

export interface ExportTexts {
  labels: Labels;
  sources: { old: string; new: string };
  options: string;
  uncompared: string[];
  /** File name without its extension. */
  name: string;
}

export type Request = { id: number } & (
  | { type: "open"; side: Side; file: File }
  | { type: "configure"; side: Side; sheet?: string; headerLine?: number }
  | { type: "compare"; keys: number[]; options: Options }
  | { type: "page"; filter: Filter; page: number }
  | { type: "export"; texts: ExportTexts }
);

export interface Failure {
  code: ErrorCode;
  details: string[];
}

export interface TableInfo {
  headerLine: number;
  rows: number;
  columns: number;
  blankRows: number;
  /** First and last filled rows above the header. */
  above: { first: number; last: number } | null;
  unnamed: string[];
  repeated: string[];
  missingFormulas: number;
  merged: number;
  encoding: Encoding | null;
  separator: Separator | null;
}

export interface SideInfo {
  name: string;
  sheets: string[];
  sheet: string | null;
  /** Null when the chosen sheet or header row cannot be read. */
  table: TableInfo | null;
  error: Failure | null;
}

export interface PairingInfo {
  shared: string[];
  removed: string[];
  added: string[];
  renamed: [string, string][];
  suggested: number[];
  /** The columns the user chose, when they still exist, or else the suggested ones. */
  keys: number[];
}

export interface Value {
  column: string;
  cell: Cell;
}
export interface Change {
  column: string;
  old: Cell;
  new: Cell;
}

export interface Item {
  status: Status;
  key: Cell[];
  oldLine: number | null;
  newLine: number | null;
  changes: Change[];
  values: Value[];
  /** Columns that are left out of `changes` or `values`. */
  hidden: number;
}

export interface Page {
  filter: Filter;
  page: number;
  pages: number;
  items: Item[];
}

export interface LineList {
  lines: number[];
  hidden: number;
}
export interface ConflictItem {
  kind: Conflict["kind"];
  key: Cell[];
  old: LineList;
  new: LineList;
}

export interface Report extends Pick<
  Comparison,
  "counts" | "skipped" | "changedCells" | "rewritten" | "retyped" | "unsure"
> {
  rows: { old: number; new: number };
  conflicts: ConflictItem[];
  conflictCount: number;
  /** True when the rows above the headers, which are not compared, differ. */
  aboveDiffers: boolean;
  page: Page;
}

export type Response = { id: number } & (
  | { type: "side"; side: Side; info: SideInfo; pairing: PairingInfo | null }
  | { type: "report"; report: Report }
  | { type: "page"; page: Page }
  | { type: "download"; name: string; data: Blob; cut: string | null }
  | { type: "error"; failure: Failure }
);
