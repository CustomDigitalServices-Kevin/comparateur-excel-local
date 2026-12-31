import { toSerial } from "../core/formats";
import type { Cell, Grid } from "../core/model";
import { compareTables } from "../core/compare";
import { defaultOptions, type Options } from "../core/canonical";
import { buildTable, pairColumns, type Table } from "../core/table";

/** A Date stands for a cell with a date format. */
export type Value = string | number | boolean | null | Date | { v: number; z: string };

export function toGrid(rows: Value[][]): Grid {
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const cell = (v: Value | undefined): Cell => {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) return { t: "n", v: toSerial(v.getTime()), z: "dd/mm/yyyy" };
    if (typeof v === "object") return { t: "n", ...v };
    if (typeof v === "string") return { t: "s", v };
    return typeof v === "number" ? { t: "n", v } : { t: "b", v };
  };
  return {
    rows: rows.map((row, index) => ({
      line: index + 1,
      cells: Array.from({ length: width }, (_, i) => cell(row[i])),
    })),
    width,
    firstColumn: 0,
    missingFormulas: 0,
  };
}

export const toTable = (rows: Value[][]): Table => buildTable(toGrid(rows));

export function compare(
  old: Value[][],
  next: Value[][],
  keys = [0],
  options: Partial<Options> = {},
) {
  const [a, b] = [toTable(old), toTable(next)];
  const pairing = pairColumns(a, b);
  const comparison = compareTables(a, b, pairing, keys, { ...defaultOptions, ...options });
  /** Short form: status, old line, new line, names of the changed columns. */
  const list = comparison.differences.map(({ status, old: from, new: to, changes }) => [
    status,
    from?.line ?? null,
    to?.line ?? null,
    ...changes.map((change) => pairing.shared[change]?.name),
  ]);
  return { ...comparison, pairing, list };
}
