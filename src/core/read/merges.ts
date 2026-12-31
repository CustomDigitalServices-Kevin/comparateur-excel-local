import type { Range } from "xlsx";
import { limits } from "../limits";
import { CompareError, type Row } from "../model";

const isFilled = ({ cells }: Row) => cells.some((cell) => cell !== null);

/**
 * Excel keeps the value of a merged range in its first cell only. A family merged beside ten items
 * belongs to the ten: repeat it down the first column of the range, on the rows that hold something
 * else. Across, a range is a title or a group of columns and stays as it is. Returns the number of
 * filled cells.
 */
export function fillMerges(rows: Row[], firstColumn: number, merges: Range[] = []) {
  const start = (rows[0]?.line ?? 1) - 1;
  const own = rows.map(isFilled);
  let [visited, count] = [0, 0];
  for (const { s, e } of merges) {
    const column = s.c - firstColumn;
    const value = rows[s.r - start]?.cells[column];
    if (!value) continue;
    const last = Math.min(e.r - start, rows.length - 1);
    // Overlapping ranges in a forged file could take forever.
    visited += Math.max(0, last - (s.r - start));
    if (visited > limits.cells) throw new CompareError("cells", [String(visited)]);
    for (let index = s.r - start + 1; index <= last; index++) {
      const cells = rows[index]?.cells;
      if (!own[index] || !cells || cells[column]) continue;
      cells[column] = value;
      count++;
    }
  }
  return count;
}
