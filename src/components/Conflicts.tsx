import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import { show } from "../ui/show";
import type { LineList, Report } from "../workers/protocol";

export function Conflicts({ report }: { report: Report }) {
  const { t, language } = useLocale();
  const { conflicts, conflictCount } = report;
  if (!conflictCount) return null;
  const lines = ({ lines: list, hidden }: LineList) => {
    if (!list.length) return t.conflicts.none;
    const more = hidden ? " " + fill(t.conflicts.more, { n: hidden.toLocaleString(language) }) : "";
    return list.join(", ") + more;
  };
  return (
    <section data-testid="conflicts">
      <h2>{t.conflicts.title}</h2>
      <p className="warning">{t.conflicts.help}</p>
      <ul className="conflicts">
        {conflicts.map((conflict) => {
          const key = conflict.key.map((cell) => show(cell, language)).join(" · ");
          return (
            <li key={conflict.kind + key}>
              <h3>
                {conflict.kind === "empty"
                  ? t.conflicts.empty
                  : fill(t.conflicts.duplicate, { key })}
              </h3>
              <dl>
                <div>
                  <dt>{t.conflicts.old}</dt>
                  <dd>{lines(conflict.old)}</dd>
                </div>
                <div>
                  <dt>{t.conflicts.new}</dt>
                  <dd>{lines(conflict.new)}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
      {conflictCount > conflicts.length && (
        <p>
          {fill(t.conflicts.moreKeys, {
            n: (conflictCount - conflicts.length).toLocaleString(language),
          })}
        </p>
      )}
    </section>
  );
}
