import { type Side, sides } from "../core/model";
import { fill } from "../i18n/fill";
import type { Messages } from "../i18n/messages";
import type { Failure, SideInfo } from "../workers/protocol";

export function describe({ code, details }: Failure, t: Messages) {
  const [detail = "", excerpt = ""] = details;
  return fill(t.errors[code], { detail, excerpt });
}

/** Columns without a header and filled rows above the header, with their file. */
export function uncompared(info: Record<Side, SideInfo | null>, t: Messages) {
  return sides.flatMap((side) => {
    const { above, unnamed = [] } = info[side]?.table ?? {};
    const file = t.files[side];
    const rows = above && {
      n: String(above.count),
      first: String(above.first),
      last: String(above.last),
    };
    return [
      ...(rows ? [fill(t.exports.rowsOf, { file, ...rows })] : []),
      ...unnamed.map((name) => fill(t.exports.columnOf, { file, name })),
    ];
  });
}
