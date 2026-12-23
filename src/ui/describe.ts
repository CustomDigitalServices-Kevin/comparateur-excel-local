import { fill } from "../i18n/fill";
import type { Messages } from "../i18n/messages";
import type { Failure } from "../workers/protocol";

export function describe({ code, details }: Failure, t: Messages) {
  const [detail = "", excerpt = ""] = details;
  return fill(t.errors[code], { detail, excerpt });
}
