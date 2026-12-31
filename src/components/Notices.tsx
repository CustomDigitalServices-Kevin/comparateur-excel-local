import type { Alike } from "../core/compare";
import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import { looksLike, reveal, show } from "../ui/show";
import type { Report } from "../workers/protocol";

interface Props {
  report: Report;
  /** Rows above the headers and columns without a header, already named. */
  above: string[];
  unnamed: string[];
}

/** What the counters alone would hide: data left out, a doubtful key, values written differently. */
export function Notices({ report, above, unnamed }: Props) {
  const { t, language } = useLocale();
  const { counts, rows, rewritten, retyped } = report;
  const n = (value: number) => value.toLocaleString(language);
  const paired = counts.modified + counts.unchanged;
  const smallest = Math.min(rows.old, rows.new);
  const alike = (text: string, { count, example }: Alike) => {
    if (!example) return null;
    const [before, after] = [show(example.old, language), show(example.new, language)];
    const print = before !== after && looksLike(before, after) ? reveal : (value: string) => value;
    return fill(text, {
      n: n(count),
      column: example.column,
      old: print(before),
      new: print(after),
    });
  };
  return (
    <>
      {report.aboveDiffers && (
        <p className="warning" data-testid="above">
          {fill(t.result.above, { names: above.join(" ; ") })}
        </p>
      )}
      {unnamed.length > 0 && (
        <p className="warning" data-testid="uncompared">
          {fill(t.result.uncompared, { names: unnamed.join(" ; ") })}
        </p>
      )}
      {paired < smallest / 2 && (
        <p className="warning" data-testid="weak-key">
          {fill(t.result.weakKey, { n: n(paired), total: n(smallest) })}
        </p>
      )}
      {rewritten.count > 0 && (
        <p className="notice" data-testid="rewritten">
          {alike(t.result.rewritten, rewritten)}
        </p>
      )}
      {retyped.count > 0 && (
        <p className="notice" data-testid="retyped">
          {alike(t.result.retyped, retyped)}
        </p>
      )}
    </>
  );
}
