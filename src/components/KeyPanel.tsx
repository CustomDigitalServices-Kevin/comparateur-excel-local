import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import type { Compare } from "../ui/useCompare";
import type { PairingInfo } from "../workers/protocol";
import { Readings } from "./Readings";

interface KeyProps {
  compare: Compare;
  shared: string[];
}

function KeyColumn({ compare, shared, position }: KeyProps & { position: number }) {
  const { t } = useLocale();
  const { keys, options } = compare;
  const key = keys[position];
  const n = String(position + 1);
  return (
    <div className="key">
      <label>
        {fill(t.key.column, { n })}
        <select
          data-testid={"key-" + String(position)}
          value={key}
          onChange={(event) => {
            const next = Number(event.target.value);
            compare.compare(
              keys.map((old, index) => (index === position ? next : old)),
              options,
            );
          }}
        >
          {shared.map((name, index) => (
            <option key={name} value={index} disabled={index !== key && keys.includes(index)}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {keys.length > 1 && (
        <button
          data-testid={"remove-key-" + String(position)}
          aria-label={fill(t.key.remove, { n })}
          onClick={() => {
            compare.compare(
              keys.filter((old) => old !== key),
              options,
            );
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}

function KeyColumns({ compare, shared }: KeyProps) {
  const { t } = useLocale();
  const { keys, options } = compare;
  const free = shared.findIndex((_, index) => !keys.includes(index));
  return (
    <div className="keys">
      {keys.map((key, position) => (
        <KeyColumn key={key} compare={compare} shared={shared} position={position} />
      ))}
      {free >= 0 && (
        <button
          data-testid="add-key"
          onClick={() => {
            compare.compare([...keys, free], options);
          }}
        >
          {t.key.add}
        </button>
      )}
    </div>
  );
}

export function KeyPanel({ compare, pairing }: { compare: Compare; pairing: PairingInfo }) {
  const { t } = useLocale();
  const { keys, options } = compare;
  const check = (name: "trim" | "ignoreCase" | "readText", describedBy?: string) => (
    <label className="check">
      <input
        type="checkbox"
        data-testid={"option-" + name}
        aria-describedby={describedBy}
        checked={options[name]}
        onChange={(event) => {
          compare.compare(keys, { ...options, [name]: event.target.checked });
        }}
      />
      {t.key[name]}
    </label>
  );
  return (
    <section>
      <h2>
        <span className="step">2</span>
        {t.key.title}
      </h2>
      {pairing.shared.length === 0 ? (
        <p role="alert" className="warning" data-testid="no-shared">
          {t.key.none}
        </p>
      ) : (
        <>
          <p>{t.key.help}</p>
          <KeyColumns compare={compare} shared={pairing.shared} />
          {keys.length === pairing.shared.length && <p className="warning">{t.key.keysOnly}</p>}
          <fieldset className="rules">
            <legend>{t.key.options}</legend>
            {check("trim")}
            {check("ignoreCase")}
            {check("readText", "read-text-help")}
            <p id="read-text-help">{t.key.readTextHelp}</p>
            <Readings compare={compare} />
          </fieldset>
        </>
      )}
    </section>
  );
}
