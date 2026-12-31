import type { Options } from "../core/canonical";
import { type Alike, type Comparison, type Difference, sameAbove } from "../core/compare";
import type { Cell, Row } from "../core/model";
import type { Pairing, Table } from "../core/table";
import {
  type ConflictItem,
  type Filter,
  type Item,
  type LineList,
  type Page,
  pageSize,
  type Report,
  shownConflicts,
  shownValues,
  type TableInfo,
} from "./protocol";
import type { Grid } from "../core/model";

export interface Result {
  comparison: Comparison;
  pairing: Pairing;
  keys: number[];
  options: Options;
  old: Table;
  new: Table;
}

const maximumText = 300;
const maximumChanges = 50;
const maximumLines = 20;

/** The page needs an extract only, never a cell of 32,767 characters. */
function short(cell: Cell | undefined): Cell {
  if (cell?.t !== "s" || cell.v.length <= maximumText) return cell ?? null;
  return { t: "s", v: cell.v.slice(0, maximumText) + "..." };
}

/** Two long texts start where they begin to differ, or the page would show them equal. */
function shortPair(old: Cell | undefined, next: Cell | undefined) {
  const cells = { old: short(old), new: short(next) };
  if (old?.t !== "s" || next?.t !== "s" || old.v === next.v) return cells;
  let start = 0;
  while (old.v[start] === next.v[start]) start++;
  if (start < maximumText) return cells;
  const cut = ({ v }: { v: string }) => short({ t: "s", v: "..." + v.slice(start - 40) });
  return { old: cut(old), new: cut(next) };
}

function item({ status, old, new: next, changes }: Difference, result: Result): Item {
  const { shared, removed, added } = result.pairing;
  const row = next ?? old;
  const cellOf = (pair: { old: number; new: number }) =>
    next ? next.cells[pair.new] : old?.cells[pair.old];
  const base = {
    status,
    key: result.keys.map((key) => {
      const pair = shared[key];
      return pair ? short(cellOf(pair)) : null;
    }),
    oldLine: old?.line ?? null,
    newLine: next?.line ?? null,
  };
  if (status === "modified") {
    const list = changes.slice(0, maximumChanges).flatMap((change) => {
      const pair = shared[change];
      if (!pair) return [];
      const { name: column } = pair;
      return [{ column, ...shortPair(old?.cells[pair.old], next?.cells[pair.new]) }];
    });
    return { ...base, changes: list, values: [], hidden: changes.length - list.length };
  }
  const own = next ? added : removed;
  const values = [
    ...shared
      .filter((_, index) => !result.keys.includes(index))
      .map((pair) => ({ column: pair.name, cell: cellOf(pair) })),
    ...own.map(({ name, index }) => ({ column: name, cell: row?.cells[index] })),
  ];
  return {
    ...base,
    changes: [],
    values: values.slice(0, shownValues).map(({ column, cell }) => ({ column, cell: short(cell) })),
    hidden: Math.max(0, values.length - shownValues),
  };
}

export function pageOf(result: Result, filter: Filter, page: number): Page {
  const list = result.comparison.differences.filter(({ status }) =>
    filter === "all" ? status !== "unchanged" : status === filter,
  );
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const current = Math.min(Math.max(0, page), pages - 1);
  const items = list
    .slice(current * pageSize, (current + 1) * pageSize)
    .map((difference) => item(difference, result));
  return { filter, page: current, pages, items };
}

function lineList(rows: Row[]): LineList {
  const lines = rows.slice(0, maximumLines).map(({ line }) => line);
  return { lines, hidden: rows.length - lines.length };
}

const shortAlike = ({ count, example }: Alike): Alike => ({
  count,
  example: example && { ...example, old: short(example.old), new: short(example.new) },
});

export function reportOf(result: Result): Report {
  const { counts, skipped, changedCells, conflicts, unsure } = result.comparison;
  return {
    counts,
    skipped,
    changedCells,
    rewritten: shortAlike(result.comparison.rewritten),
    retyped: shortAlike(result.comparison.retyped),
    unsure,
    rows: { old: result.old.rows.length, new: result.new.rows.length },
    conflicts: conflicts
      .slice(0, shownConflicts)
      .map(({ kind, key, old, new: next }): ConflictItem => ({
        kind,
        key: key.map(short),
        old: lineList(old),
        new: lineList(next),
      })),
    conflictCount: conflicts.length,
    aboveDiffers: !sameAbove(result.old, result.new, result.options),
    page: pageOf(result, "all", 0),
  };
}

function above(rows: Row[]) {
  const [first, last] = [rows[0], rows.at(-1)];
  return first && last ? { first: first.line, last: last.line } : null;
}

export function tableInfo(table: Table, grid: Grid): TableInfo {
  return {
    headerLine: table.headerLine,
    rows: table.rows.length,
    columns: table.columns.length,
    blankRows: table.blankRows,
    above: above(table.above),
    unnamed: table.unnamed,
    repeated: table.repeated,
    missingFormulas: grid.missingFormulas,
    merged: grid.merged ?? 0,
    encoding: grid.encoding ?? null,
    separator: grid.separator ?? null,
  };
}
