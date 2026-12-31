import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import { rowsAbove, unnamedColumns } from "../ui/describe";
import { looksLike, reveal, show } from "../ui/show";
import type { Compare } from "../ui/useCompare";
import { Notices } from "./Notices";
import { type Cell, sides } from "../core/model";
import type { Change, Filter, Item, PairingInfo, Report } from "../workers/protocol";

const filters: readonly Filter[] = ["all", "modified", "added", "removed", "unchanged"];

function ChangeLine({ change }: { change: Change }) {
  const { t, language } = useLocale();
  let before = show(change.old, language);
  let after = show(change.new, language);
  // "12" and 12, or "a" and "a ", would look the same.
  const typed = change.old && change.new && change.old.t !== change.new.t;
  if (before !== after && looksLike(before, after)) {
    before = reveal(before);
    after = reveal(after);
  }
  const value = (text: string, cell: Cell) => (
    <>
      {text || <i>{t.result.empty}</i>}
      {typed && cell && <small>{t.result.types[cell.t]}</small>}
    </>
  );
  return (
    <div className="change">
      <dt>{change.column}</dt>
      <dd>
        <del>
          <span className="sr">{t.result.before} </span>
          {value(before, change.old)}
        </del>
        <span aria-hidden="true">→</span>
        <ins>
          <span className="sr">{t.result.after} </span>
          {value(after, change.new)}
        </ins>
      </dd>
    </div>
  );
}

function Values({ item }: { item: Item }) {
  const { t, language } = useLocale();
  return (
    <>
      <dl className="changes">
        {item.changes.map((change) => (
          <ChangeLine key={change.column} change={change} />
        ))}
        {item.values.map(({ column, cell }) => (
          <div className="change" key={column}>
            <dt>{column}</dt>
            <dd>{show(cell, language) || <i>{t.result.empty}</i>}</dd>
          </div>
        ))}
      </dl>
      {item.hidden > 0 && <small>{fill(t.result.more, { n: String(item.hidden) })}</small>}
    </>
  );
}

function Rows({ items, keyName }: { items: Item[]; keyName: string }) {
  const { t, language } = useLocale();
  const n = (line: number) => line.toLocaleString(language);
  return (
    <table className="cards" data-testid="differences">
      <thead>
        <tr>
          <th scope="col">{keyName}</th>
          <th scope="col">{t.result.status}</th>
          <th scope="col">{t.result.lines}</th>
          <th scope="col">{t.result.values}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={String(item.oldLine) + "-" + String(item.newLine)}>
            <th scope="row">{item.key.map((cell) => show(cell, language)).join(" · ")}</th>
            <td data-label={t.result.status}>
              <span className={"badge " + item.status}>{t.statuses[item.status]}</span>
            </td>
            <td data-label={t.result.lines}>
              <span className="lines">
                {item.oldLine !== null && (
                  <span>{fill(t.result.lineOld, { n: n(item.oldLine) })}</span>
                )}
                {item.newLine !== null && (
                  <span>{fill(t.result.lineNew, { n: n(item.newLine) })}</span>
                )}
              </span>
            </td>
            <td className="wide">
              <Values item={item} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Filters({ compare, report }: { compare: Compare; report: Report }) {
  const { t, language } = useLocale();
  const { counts, page } = report;
  const all = counts.modified + counts.added + counts.removed;
  return (
    <div role="group" aria-label={t.result.filter} className="filters">
      {filters.map((filter) => (
        <button
          key={filter}
          data-testid={"filter-" + filter}
          aria-pressed={page.filter === filter}
          onClick={() => {
            compare.turn(filter, 0);
          }}
        >
          {t.result[filter]}{" "}
          <b>{(filter === "all" ? all : counts[filter]).toLocaleString(language)}</b>
        </button>
      ))}
    </div>
  );
}

function Pager({ compare, report }: { compare: Compare; report: Report }) {
  const { t } = useLocale();
  const { filter, page, pages } = report.page;
  if (pages < 2) return null;
  const go = (label: string, target: number, testId: string) => (
    <button
      data-testid={testId}
      disabled={target < 0 || target >= pages}
      onClick={() => {
        compare.turn(filter, target);
      }}
    >
      {label}
    </button>
  );
  return (
    <div className="pager">
      {go(t.result.previous, page - 1, "previous")}
      <span data-testid="page">
        {fill(t.result.page, { page: String(page + 1), pages: String(pages) })}
      </span>
      {go(t.result.next, page + 1, "next")}
    </div>
  );
}

interface Props {
  compare: Compare;
  report: Report;
  pairing: PairingInfo;
}

export function Differences({ compare, report, pairing }: Props) {
  const { t, language } = useLocale();
  const { counts, rows, skipped, page } = report;
  const n = (value: number) => value.toLocaleString(language);
  const names = compare.keys.map((key) => pairing.shared[key] ?? "").join(" · ");
  const manySheets = sides.some((side) => (compare[side]?.sheets.length ?? 0) > 1);
  const none = counts.modified + counts.added + counts.removed === 0;
  return (
    <section data-testid="result">
      <h2>
        <span className="step">3</span>
        {t.result.title}
      </h2>
      <Filters compare={compare} report={report} />
      <p data-testid="balance">
        {fill(t.result.balance, {
          old: n(rows.old),
          new: n(rows.new),
          skippedOld: n(skipped.old),
          skippedNew: n(skipped.new),
        })}
      </p>
      <Notices report={report} above={rowsAbove(compare, t)} unnamed={unnamedColumns(compare, t)} />
      {pairing.added.length > 0 && (
        <p className="columns" data-testid="columns-added">
          {fill(t.result.addedColumns, { names: pairing.added.join(", ") })}
        </p>
      )}
      {pairing.removed.length > 0 && (
        <p className="columns" data-testid="columns-removed">
          {fill(t.result.removedColumns, { names: pairing.removed.join(", ") })}
        </p>
      )}
      {pairing.renamed.length > 0 && (
        <p className="columns" data-testid="columns-renamed">
          {fill(t.result.renamedColumns, {
            names: pairing.renamed
              .map(([old, name]) => fill(t.result.renamedColumn, { old, name }))
              .join(", "),
          })}
        </p>
      )}
      {page.items.length > 0 ? (
        <Rows items={page.items} keyName={names} />
      ) : (
        <p data-testid="nothing">
          {page.filter !== "all" || !none
            ? t.result.nothing
            : skipped.old + skipped.new > 0
              ? t.result.identicalButSkipped
              : t.result.identical}
          {page.filter === "all" && manySheets && " " + t.result.otherSheets}
        </p>
      )}
      <Pager compare={compare} report={report} />
    </section>
  );
}
