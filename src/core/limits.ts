// Excel limits: see docs/sources.md. Size and cell budgets: measured with scripts/measure.mjs,
// results in the README. Each budget applies to one file.
export const limits = {
  size: 32 * 1024 * 1024,
  cells: 1_500_000,
  expanded: 160 * 1024 * 1024,
  ratio: 200,
  rows: 1_048_576,
  columns: 16_384,
  characters: 32_767,
  /** Significant digits that Excel keeps in a number. */
  precision: 15,
} as const;
