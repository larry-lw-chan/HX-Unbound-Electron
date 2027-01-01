// File report notice: the outcome of a live preset-file job and what the player should know of its
// presets — another device's changed/omitted sentence and the entries left out. Presentational:
// the page passes the report and a dismiss callback.

import type { FileReport } from "../../../../shared/types/floorFiles";

export interface FileReportNoticeProps {
  report: FileReport;
  onDismiss?: () => void;
}

/** Shows the file job's outcome as a notice with the per-preset notes underneath. */
export default function FileReportNotice({ report, onDismiss }: FileReportNoticeProps) {
  return (
    <div className="file-report" role="status" aria-label="File report">
      <p className="file-report-text">{report.text}</p>
      {report.notes.length > 0 ? (
        <ul className="file-report-notes">
          {report.notes.map((note, at) => (
            <li key={at}>{note}</li>
          ))}
        </ul>
      ) : null}
      {report.omitted.length > 0 ? (
        <ul className="file-report-omitted">
          {report.omitted.map((item, at) => (
            <li key={at}>{item}</li>
          ))}
        </ul>
      ) : null}
      {onDismiss ? (
        <button className="btn file-report-close" onClick={onDismiss}>
          Close
        </button>
      ) : null}
    </div>
  );
}
