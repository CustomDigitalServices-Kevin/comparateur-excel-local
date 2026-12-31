export type Cell =
  | { t: "s"; v: string }
  /** `z` is the number format. Dates are numbers in the 1900 calendar. */
  | { t: "n"; v: number; z?: string }
  | { t: "b"; v: boolean }
  | { t: "e"; v: string }
  | null;

export interface Row {
  /** Row number as Excel shows it. */
  line: number;
  cells: Cell[];
}

export type Encoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";
export type Separator = ";" | "," | "\t" | "|";

export interface Grid {
  rows: Row[];
  /** Index of the first column in the sheet. */
  firstColumn: number;
  width: number;
  /** Formulas saved without a result: their cells are read as empty. */
  missingFormulas: number;
  /** Cells of merged ranges filled with the value of their first cell. */
  merged?: number;
  separator?: Separator;
  encoding?: Encoding;
}

export interface Book {
  /** Empty for a text file. */
  sheets: string[];
  /** Opened by default: the first visible sheet. Null for a text file. */
  first: string | null;
  grid: (sheet?: string) => Grid;
}

export const sides = ["old", "new"] as const;
export type Side = (typeof sides)[number];

export type ErrorCode =
  | "unsupported"
  | "encrypted"
  | "empty"
  | "emptySheet"
  | "sheet"
  | "header"
  | "size"
  | "cells"
  | "dimensions"
  | "expanded"
  | "ratio"
  | "corrupt"
  | "zip64"
  | "quotes"
  | "memory"
  | "changed"
  | "worker"
  | "internal"
  | "tooLarge";

export class CompareError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details: string[] = [],
    cause?: unknown,
  ) {
    super(code, { cause });
    this.name = "CompareError";
  }
}
