// Whole-library dependency dialog: shows scan progress while the check runs, then the stored presets
// that use the capture number or IR slot/hash and any preset that could not be read.

import type { PresetUsageReport } from "../../../../shared/types/floorPresetScan";

export interface PresetUsageProgress {
  done: number;
  of: number;
  label?: string;
}

export interface PresetUsageDialogProps {
  /** What is being checked, e.g. "Capture 5" or "IR slot 12". */
  title: string;
  /** Latest scan progress while the check runs. */
  progress?: PresetUsageProgress;
  /** The finished check; absent while it still runs. */
  report?: PresetUsageReport | null;
  /** Stops the scan or dismisses the dialog. */
  onCancel?: () => void;
}

/** The presets that use the checked entry and the presets that blocked a complete answer. */
function ReportLines({ report }: { report: PresetUsageReport }) {
  return (
    <div className="preset-usage-report">
      {report.users.length > 0 ? (
        <>
          <p>These stored presets use it:</p>
          <ul>
            {report.users.map((name) => (
              <li key={`user-${name}`}>{name}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>No stored preset uses it.</p>
      )}
      {report.blocked.length > 0 ? (
        <>
          <p>These presets could not be read, so nothing is changed:</p>
          <ul>
            {report.blocked.map((name) => (
              <li key={`blocked-${name}`}>{name}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** Renders scan progress or the affected-presets answer. */
export default function PresetUsageDialog({ title, progress, report, onCancel }: PresetUsageDialogProps) {
  const running = !report;
  return (
    <div className="preset-usage-dialog" role="dialog" aria-modal="true" aria-label={title}>
      <h3>{title}</h3>
      {running ? (
        <div className="preset-usage-progress" role="status" aria-live="polite">
          <progress value={progress?.done ?? 0} max={Math.max(progress?.of ?? 1, 1)} />
          <p>
            {progress
              ? `${progress.done} of ${progress.of} presets checked${progress.label ? ` · ${progress.label}` : ""}`
              : "Checking every stored preset…"}
          </p>
        </div>
      ) : (
        <ReportLines report={report} />
      )}
      {onCancel ? (
        <button className="btn" onClick={onCancel}>
          {running ? "Stop check" : "Close"}
        </button>
      ) : null}
    </div>
  );
}
