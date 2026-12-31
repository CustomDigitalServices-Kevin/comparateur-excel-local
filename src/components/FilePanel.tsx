import { useRef, useState } from "react";
import { type Side, sides } from "../core/model";
import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import { exampleFiles } from "../ui/example";
import type { Compare } from "../ui/useCompare";
import type { SideInfo } from "../workers/protocol";
import { describe } from "../ui/describe";

interface Props {
  compare: Compare;
  side: Side;
}

function HeaderRow({ compare, side, line }: Props & { line: number }) {
  const { t } = useLocale();
  const [typed, type] = useState(String(line));
  const [known, follow] = useState(line);
  // Another sheet or file brings its own header row.
  if (known !== line) {
    follow(line);
    type(String(line));
  }
  const commit = () => {
    const headerLine = Number(typed);
    if (Number.isInteger(headerLine) && headerLine > 0) {
      if (headerLine !== line) compare.configure(side, { headerLine });
    } else type(String(line));
  };
  return (
    <label>
      {t.files.header}
      <input
        type="number"
        min={1}
        step={1}
        data-testid={"header-" + side}
        value={typed}
        onChange={(event) => {
          type(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
    </label>
  );
}

function Notes({ info, side }: { info: SideInfo; side: Side }) {
  const { t, language } = useLocale();
  const { table, error } = info;
  if (error) {
    return (
      <p role="alert" className="warning" data-testid={"error-" + side}>
        {describe(error, t)}
      </p>
    );
  }
  if (!table) return null;
  const n = (value: number) => value.toLocaleString(language);
  const { encoding, separator, unnamed, repeated, missingFormulas, blankRows, merged, above } =
    table;
  return (
    <>
      <p data-testid={"info-" + side}>
        {fill(t.files.summary, { rows: n(table.rows), columns: n(table.columns) })}
        {blankRows > 0 && " " + fill(t.files.blank, { n: n(blankRows) })}
        {merged > 0 && " " + fill(t.files.merged, { n: n(merged) })}
        {above &&
          " " + fill(t.files.above, { first: String(above.first), last: String(above.last) })}
      </p>
      {encoding && separator && (
        <p>{fill(t.files.text, { encoding, separator: t.separators[separator] })}</p>
      )}
      {missingFormulas > 0 && (
        <p className="warning">{fill(t.files.missing, { n: n(missingFormulas) })}</p>
      )}
      {unnamed.length > 0 && (
        <p className="warning">{fill(t.files.unnamed, { names: unnamed.join(", ") })}</p>
      )}
      {repeated.length > 0 && (
        <p className="warning">{fill(t.files.repeated, { names: repeated.join(", ") })}</p>
      )}
    </>
  );
}

function Settings({ compare, side, info }: Props & { info: SideInfo }) {
  const { t } = useLocale();
  const { sheets, sheet, table, error } = info;
  // A wrong header row can be corrected in place.
  const line = table?.headerLine ?? (error?.code === "header" ? Number(error.details[0]) : null);
  return (
    <div className="fields">
      {sheets.length > 0 && (
        <label>
          {t.files.sheet}
          <select
            data-testid={"sheet-" + side}
            value={sheet ?? ""}
            onChange={(event) => {
              compare.configure(side, { sheet: event.target.value });
            }}
          >
            {sheets.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
      {line !== null && <HeaderRow compare={compare} side={side} line={line} />}
    </div>
  );
}

function Browse({ compare, side }: Props) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const chosen = compare[side] !== null;
  const browse = side === "old" ? t.files.browseOld : t.files.browseNew;
  const replace = side === "old" ? t.files.replaceOld : t.files.replaceNew;
  return (
    <>
      <input
        type="file"
        hidden
        ref={input}
        data-testid={"file-" + side}
        accept=".xlsx,.xlsm,.xls,.csv,.txt,.tsv"
        aria-label={browse}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) compare.open(side, file);
          event.target.value = "";
        }}
      />
      <button
        className={chosen ? "" : "primary"}
        data-testid={"browse-" + side}
        {...(chosen ? { "aria-label": replace } : {})}
        onClick={() => input.current?.click()}
      >
        {chosen ? t.files.replace : browse}
      </button>
    </>
  );
}

function FileCard({ compare, side }: Props) {
  const { t } = useLocale();
  const [drag, setDrag] = useState(false);
  const info = compare[side];
  return (
    <div
      role="group"
      aria-label={t.files[side]}
      className={"file" + (info ? " filled" : "") + (drag ? " drag" : "")}
      onDragOver={(event) => {
        event.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => {
        setDrag(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDrag(false);
        const file = event.dataTransfer.files[0];
        if (file) compare.open(side, file);
      }}
    >
      <div className="file-head">
        <h3>{t.files[side]}</h3>
        <Browse compare={compare} side={side} />
      </div>
      {info ? (
        <>
          <p className="file-name" data-testid={"name-" + side}>
            {info.name}
          </p>
          <Settings compare={compare} side={side} info={info} />
          <Notes info={info} side={side} />
        </>
      ) : (
        <p>{t.files.drop}</p>
      )}
    </div>
  );
}

export function FilePanel({ compare }: { compare: Compare }) {
  const { t, language } = useLocale();
  return (
    <section>
      <h2>
        <span className="step">1</span>
        {t.files.title}
      </h2>
      <div className="files">
        {sides.map((side) => (
          <FileCard key={side} compare={compare} side={side} />
        ))}
      </div>
      <p>{t.files.formats}</p>
      {!compare.old && !compare.new && (
        <button
          className="link"
          data-testid="example"
          onClick={() => {
            const files = exampleFiles(language);
            compare.open("old", files.old);
            compare.open("new", files.new);
          }}
        >
          {t.files.example}
        </button>
      )}
    </section>
  );
}
