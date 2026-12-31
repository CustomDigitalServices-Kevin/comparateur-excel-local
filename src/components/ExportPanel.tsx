import type { Side } from "../core/model";
import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import type { Compare } from "../ui/useCompare";
import { rowsAbove, unnamedColumns } from "../ui/describe";
import type { ExportTexts } from "../workers/protocol";

export function ExportPanel({ compare }: { compare: Compare }) {
  const { t } = useLocale();

  function texts(): ExportTexts {
    const { options } = compare;
    const source = (side: Side) => {
      const { name = "", sheet = null } = compare[side] ?? {};
      return sheet === null ? name : fill(t.exports.sheetOf, { name, sheet });
    };
    const rule = (name: "trim" | "ignoreCase" | "readText") =>
      fill(t.exports.rule, {
        name: t.key[name],
        value: options[name] ? t.exports.yes : t.exports.no,
      });
    const { decimal, order } = options;
    const chosen = (name: string, value: string) => fill(t.exports.rule, { name, value });
    const readings = [
      ...(decimal ? [chosen(t.key.decimal, t.key.decimals[decimal])] : []),
      ...(order ? [chosen(t.key.order, t.key.orders[order])] : []),
    ];
    return {
      labels: t.workbook,
      sources: { old: source("old"), new: source("new") },
      options: [rule("trim"), rule("ignoreCase"), rule("readText"), ...readings].join(". "),
      uncompared: [
        ...rowsAbove(compare, t),
        ...(compare.report?.aboveDiffers ? [t.exports.aboveDiffers] : []),
        ...unnamedColumns(compare, t),
      ],
      name: t.exports.file + "-" + (compare.new?.name ?? "").replace(/\.[^.]+$/, ""),
    };
  }

  return (
    <section>
      <h2>
        <span className="step">4</span>
        {t.exports.title}
      </h2>
      <p>{t.exports.help}</p>
      <button
        className="primary"
        data-testid="export"
        disabled={compare.busy}
        onClick={() => {
          compare.save(texts());
        }}
      >
        {t.exports.button}
      </button>
    </section>
  );
}
