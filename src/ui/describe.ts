import { type Side, sides } from "../core/model";
import { fill } from "../i18n/fill";
import type { Messages } from "../i18n/messages";
import type { Failure, SideInfo } from "../workers/protocol";

export function describe({ code, details }: Failure, t: Messages) {
  const [detail = "", excerpt = ""] = details;
  return fill(t.errors[code], { detail, excerpt });
}

/** Rows above the header of each file. */
export function rowsAbove(info: Record<Side, SideInfo | null>, t: Messages) {
  return sides.flatMap((side) => {
    const above = info[side]?.table?.above;
    if (!above) return [];
    const [first, last] = [String(above.first), String(above.last)];
    return [fill(t.exports.rowsOf, { file: t.files[side], first, last })];
  });
}

/** Columns that hold values below an empty header, with their file. */
export function unnamedColumns(info: Record<Side, SideInfo | null>, t: Messages) {
  return sides.flatMap((side) =>
    (info[side]?.table?.unnamed ?? []).map((name) =>
      fill(t.exports.columnOf, { file: t.files[side], name }),
    ),
  );
}
