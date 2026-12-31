import type { Options } from "../core/canonical";
import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import type { Compare } from "../ui/useCompare";

/** Lets the user settle the texts that can be read in two ways, when the files hold some. */
export function Readings({ compare }: { compare: Compare }) {
  const { t } = useLocale();
  const { keys, options, report } = compare;
  const choose = (change: Partial<Options>) => {
    compare.compare(keys, { ...options, ...change });
  };
  const number = report?.unsure.number ?? null;
  const date = report?.unsure.date ?? null;
  return (
    <>
      {(number !== null || options.decimal) && options.readText && (
        <label className="reading">
          {number === null ? t.key.decimal : fill(t.key.unsureNumber, { text: number })}
          <select
            data-testid="reading-decimal"
            value={options.decimal ?? ""}
            onChange={({ target: { value } }) => {
              choose({ decimal: value === "comma" || value === "point" ? value : null });
            }}
          >
            <option value="">{t.key.keepText}</option>
            <option value="comma">{t.key.decimals.comma}</option>
            <option value="point">{t.key.decimals.point}</option>
          </select>
        </label>
      )}
      {(date !== null || options.order) && options.readText && (
        <label className="reading">
          {date === null ? t.key.order : fill(t.key.unsureDate, { text: date })}
          <select
            data-testid="reading-order"
            value={options.order ?? ""}
            onChange={({ target: { value } }) => {
              choose({ order: value === "DMY" || value === "MDY" ? value : null });
            }}
          >
            <option value="">{t.key.keepText}</option>
            <option value="DMY">{t.key.orders.DMY}</option>
            <option value="MDY">{t.key.orders.MDY}</option>
          </select>
        </label>
      )}
    </>
  );
}
