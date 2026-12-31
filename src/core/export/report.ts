import type { Comparison, Conflict, Difference, Status } from "../compare";
import { limits } from "../limits";
import { type Cell, CompareError, type Row } from "../model";
import type { Column, Pair, Pairing } from "../table";
import { writeWorkbook } from "./package";
import { isTooLong, type OutputCell, type Sheet } from "./sheet";
import type { Fill } from "./styles";

/** Every text of the workbook, in the language of the interface. */
export interface Labels {
  sheets: { summary: string; comparison: string; changes: string; conflicts: string };
  status: Record<Status | Conflict["kind"], string>;
  /** Added to the name of a changed column. */
  oldSuffix: string;
  newSuffix: string;
  statusHeader: string;
  oldLine: string;
  newLine: string;
  column: string;
  oldValue: string;
  newValue: string;
  reason: string;
  oldFile: string;
  newFile: string;
  key: string;
  removedColumns: string;
  addedColumns: string;
  renamedColumns: string;
  uncomparedColumns: string;
  skippedOld: string;
  skippedNew: string;
  changedCells: string;
  rewritten: string;
  retyped: string;
  options: string;
  legend: string;
  legendOld: string;
  legendNew: string;
  truncated: string;
  cutTexts: string;
  line: string;
}

export interface ReportInput {
  comparison: Comparison;
  pairing: Pairing;
  keys: readonly number[];
  labels: Labels;
  /** Source of each side, such as "prices.xlsx, sheet 2026". */
  sources: { old: string; new: string };
  /** Active options, already written in the language of the interface. */
  options: string;
  /** Columns with values below an empty header, already named. */
  uncompared: string[];
}

const text = (v: string, fill: Fill = "none", bold = false): OutputCell => ({
  cell: v ? { t: "s", v } : null,
  fill,
  bold,
});
const number = (v: number | undefined, fill: Fill = "none"): OutputCell => ({
  cell: v === undefined ? null : { t: "n", v },
  fill,
});
const header = (names: string[]) => names.map((name) => text(name, "header"));
const at = (row: Row | null, index: number): Cell => row?.cells[index] ?? null;
const statusFill: Record<Status, Fill> = {
  modified: "new",
  added: "added",
  removed: "removed",
  unchanged: "none",
};

/** Number and first places of the texts cut in the workbook, or null when there is none. */
export function cutTexts({ comparison, pairing, labels }: ReportInput): string | null {
  const places: string[] = [];
  let count = 0;
  const { shared, removed, added } = pairing;
  const sides = [
    [labels.oldFile, [...shared.map((pair) => ({ name: pair.name, index: pair.old })), ...removed]],
    [labels.newFile, [...shared.map((pair) => ({ name: pair.name, index: pair.new })), ...added]],
  ] as const;
  const visit = (rows: readonly (Row | null)[], [file, columns]: (typeof sides)[number]) => {
    for (const row of rows) {
      for (const { name, index } of columns) {
        if (!row || !isTooLong(at(row, index))) continue;
        if (++count <= 5) places.push(`${file}, ${labels.line} ${String(row.line)}, ${name}`);
      }
    }
  };
  for (const { old, new: next } of comparison.differences) {
    visit([old], sides[0]);
    visit([next], sides[1]);
  }
  for (const { old, new: next } of comparison.conflicts) {
    visit(old, sides[0]);
    visit(next, sides[1]);
  }
  if (!count) return null;
  return `${String(count)} : ${places.join(" ; ")}${count > places.length ? " ; ..." : ""}`;
}

function summarySheet(input: ReportInput): Sheet {
  const { comparison, pairing, labels, keys, sources } = input;
  const { counts, skipped, changedCells } = comparison;
  const cut = cutTexts(input);
  const names = (columns: Column[]) => columns.map(({ name }) => name).join(", ");
  const line = (label: string, value: string): OutputCell[] => [
    text(label, "none", true),
    text(value),
  ];
  const count = (label: string, value: number, fill: Fill = "none") => [
    text(label, fill, true),
    number(value),
  ];
  return {
    name: labels.sheets.summary,
    widths: [38, 70],
    filter: false,
    rows: () => [
      line(labels.oldFile, sources.old),
      line(labels.newFile, sources.new),
      line(labels.key, keys.map((key) => pairing.shared[key]?.name ?? "").join(", ")),
      line(labels.options, input.options),
      [],
      count(labels.status.modified, counts.modified, "new"),
      count(labels.status.added, counts.added, "added"),
      count(labels.status.removed, counts.removed, "removed"),
      count(labels.status.unchanged, counts.unchanged),
      count(labels.skippedOld, skipped.old, "skipped"),
      count(labels.skippedNew, skipped.new, "skipped"),
      count(labels.changedCells, changedCells),
      count(labels.rewritten, comparison.rewritten.count),
      count(labels.retyped, comparison.retyped.count),
      ...(changedCells > limits.rows - 1 ? [line(labels.sheets.changes, labels.truncated)] : []),
      ...(cut ? [line(labels.cutTexts, cut)] : []),
      [],
      line(labels.removedColumns, names(pairing.removed)),
      line(labels.addedColumns, names(pairing.added)),
      line(
        labels.renamedColumns,
        pairing.renamed.map(([old, name]) => old + " → " + name).join(", "),
      ),
      line(labels.uncomparedColumns, input.uncompared.join(", ")),
      [],
      [text(labels.legend, "none", true), text(labels.legendOld, "old")],
      [text(""), text(labels.legendNew, "new")],
    ],
  };
}

interface Layout {
  shared: { pair: Pair; position: number; changed: boolean }[];
  pairing: Pairing;
}

function comparisonRow(layout: Layout, status: OutputCell, difference: Difference): OutputCell[] {
  const { old, new: next, changes } = difference;
  // The whole line of an added, removed or left out row carries its color.
  const whole = difference.status === "modified" ? "none" : (status.fill ?? "none");
  const line = [status, number(old?.line, whole), number(next?.line, whole)];
  for (const { pair, position, changed } of layout.shared) {
    const before = at(old, pair.old);
    const after = at(next, pair.new);
    if (!changed) {
      line.push({ cell: next ? after : before, fill: whole });
      continue;
    }
    const differs = changes.includes(position);
    line.push({ cell: before, fill: differs ? "old" : whole });
    line.push({ cell: after, fill: differs ? "new" : whole });
  }
  for (const { index } of layout.pairing.removed) line.push({ cell: at(old, index), fill: whole });
  for (const { index } of layout.pairing.added) line.push({ cell: at(next, index), fill: whole });
  return line;
}

function comparisonSheet({ comparison, pairing, labels }: ReportInput): Sheet {
  const { differences, conflicts, skipped } = comparison;
  const changed = new Set<number>();
  for (const { changes } of differences) for (const change of changes) changed.add(change);
  const layout: Layout = {
    pairing,
    shared: pairing.shared.map((pair, position) => ({
      pair,
      position,
      changed: changed.has(position),
    })),
  };
  const names = layout.shared.flatMap(({ pair: { name }, changed: split }) =>
    split
      ? [text(name + labels.oldSuffix, "old", true), text(name + labels.newSuffix, "new", true)]
      : header([name]),
  );
  const first = [
    ...header([labels.statusHeader, labels.oldLine, labels.newLine]),
    ...names,
    ...pairing.removed.map(({ name }) => text(name, "removed", true)),
    ...pairing.added.map(({ name }) => text(name, "added", true)),
  ];
  const height = differences.length + skipped.old + skipped.new + 1;
  if (height > limits.rows || first.length > limits.columns) {
    throw new CompareError("tooLarge", [String(height), String(first.length)]);
  }
  function* rows() {
    yield first;
    for (const difference of differences) {
      const { status } = difference;
      yield comparisonRow(layout, text(labels.status[status], statusFill[status]), difference);
    }
    for (const { kind, old, new: next } of conflicts) {
      const status = text(labels.status[kind], "skipped");
      const base = { status: "unchanged", changes: [] } as const;
      for (const row of old) yield comparisonRow(layout, status, { ...base, old: row, new: null });
      for (const row of next) yield comparisonRow(layout, status, { ...base, old: null, new: row });
    }
  }
  const widths = first.map((_, index) => (index === 0 ? 24 : index < 3 ? 14 : 20));
  return { name: labels.sheets.comparison, widths, filter: true, rows };
}

function changesSheet({ comparison, pairing, keys, labels }: ReportInput): Sheet {
  const keyPairs = keys.flatMap((key) => pairing.shared[key] ?? []);
  function* rows() {
    yield header([
      ...keyPairs.map(({ name }) => name),
      labels.oldLine,
      labels.newLine,
      labels.column,
      labels.oldValue,
      labels.newValue,
    ]);
    let left = limits.rows - 1;
    for (const { old, new: next, changes } of comparison.differences) {
      for (const change of changes) {
        const pair = pairing.shared[change];
        if (!pair) continue;
        if (left-- <= 0) return;
        yield [
          ...keyPairs.map((key): OutputCell => ({ cell: at(next, key.new) })),
          number(old?.line),
          number(next?.line),
          text(pair.name),
          { cell: at(old, pair.old), fill: "old" as const },
          { cell: at(next, pair.new), fill: "new" as const },
        ];
      }
    }
  }
  const widths = [...keyPairs.map(() => 20), 14, 14, 24, 30, 30];
  return { name: labels.sheets.changes, widths, filter: true, rows };
}

function conflictsSheet({ comparison, pairing, keys, labels }: ReportInput): Sheet {
  const names = keys.map((key) => pairing.shared[key]?.name ?? "");
  /** A long list of rows is cut to the size of a cell: the comparison sheet holds them all. */
  const lines = (rows: Row[]) => {
    const all = rows.map(({ line }) => String(line));
    return all.slice(0, 2000).join(", ") + (all.length > 2000 ? "..." : "");
  };
  function* rows() {
    yield header([labels.reason, ...names, labels.oldLine, labels.newLine]);
    for (const { kind, key, old, new: next } of comparison.conflicts) {
      yield [
        text(labels.status[kind], "skipped"),
        ...key.map((cell): OutputCell => ({ cell })),
        text(lines(old)),
        text(lines(next)),
      ];
    }
  }
  const widths = [24, ...names.map(() => 20), 30, 30];
  return { name: labels.sheets.conflicts, widths, filter: true, rows };
}

export function writeReport(input: ReportInput) {
  return writeWorkbook([
    summarySheet(input),
    comparisonSheet(input),
    changesSheet(input),
    ...(input.comparison.conflicts.length ? [conflictsSheet(input)] : []),
  ]);
}
