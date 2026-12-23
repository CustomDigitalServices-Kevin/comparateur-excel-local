import { Conflicts } from "../components/Conflicts";
import { Differences } from "../components/Differences";
import { ExportPanel } from "../components/ExportPanel";
import { FilePanel } from "../components/FilePanel";
import { KeyPanel } from "../components/KeyPanel";
import { useLocale } from "../i18n/context";
import { fill } from "../i18n/fill";
import { describe } from "./describe";
import { useCompare } from "./useCompare";
import "./tool.css";

export function Tool() {
  const { t } = useLocale();
  const compare = useCompare();
  const { pairing, report, error, busy, saved, cut } = compare;
  return (
    <>
      <FilePanel compare={compare} />
      {error && (
        <p role="alert" className="warning" data-testid="error">
          {describe(error, t)}
        </p>
      )}
      {pairing && <KeyPanel compare={compare} pairing={pairing} />}
      {pairing && report && (
        <>
          <Differences compare={compare} report={report} pairing={pairing} />
          <Conflicts report={report} />
          <ExportPanel compare={compare} />
        </>
      )}
      <div role="status" className="live" data-testid="status" data-busy={busy}>
        {busy && <span className="status working">{t.busy}</span>}
        {!busy && saved && <p className="saved">{fill(t.exports.saved, { name: saved })}</p>}
        {!busy && cut && (
          <p className="warning" data-testid="cut">
            {fill(t.exports.cut, { list: cut })}
          </p>
        )}
      </div>
    </>
  );
}
