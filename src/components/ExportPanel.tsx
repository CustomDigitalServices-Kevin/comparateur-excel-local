import type { Options } from "../core/canonical";
import { type Side, sides } from "../core/model";
import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import type { Compare } from "../ui/useCompare";
import type { ExportTexts } from "../workers/protocol";

export function ExportPanel({ compare }: { compare: Compare }) {
  const { t } = useLocale();

  function texts(): ExportTexts {
    const { options } = compare;
    const source = (side: Side) => {
      const { name = "", sheet = null } = compare[side] ?? {};
      return sheet === null ? name : fill(t.exports.sheetOf, { name, sheet });
    };
    const rule = (name: keyof Options) =>
      fill(t.exports.rule, {
        name: t.key[name],
        value: options[name] ? t.exports.yes : t.exports.no,
      });
    return {
      labels: t.workbook,
      sources: { old: source("old"), new: source("new") },
      options: [rule("trim"), rule("ignoreCase"), rule("readText")].join(". "),
      uncompared: sides.flatMap((side) =>
        (compare[side]?.table?.unnamed ?? []).map((name) =>
          fill(t.exports.columnOf, { file: t.files[side], name }),
        ),
      ),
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
