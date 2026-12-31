import { type Side, sides } from "../core/model";
import { fill } from "../i18n/fill";
import type { Messages } from "../i18n/messages";
import type { Failure, SideInfo } from "../workers/protocol";

export function describe({ code, details }: Failure, t: Messages) {
  const [detail = "", excerpt = ""] = details;
  return fill(t.errors[code], { detail, excerpt });
}

/** Columns that hold values below an empty header, with their file. */
export function uncomparedColumns(info: Record<Side, SideInfo | null>, t: Messages) {
  return sides.flatMap((side) =>
    (info[side]?.table?.unnamed ?? []).map((name) =>
      fill(t.exports.columnOf, { file: t.files[side], name }),
    ),
  );
}
