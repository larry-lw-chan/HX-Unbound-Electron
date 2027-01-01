// The whole-Floor job banner: progress, an orderly stop, and the resume action for a stopped restore.

import { useWorkbenchRuntime, useWorkbenchStore } from "../../WorkbenchContext";

/** Shows the one running or last whole-Floor job with its stop/continue actions. */
export default function BackupJobs() {
  const { ask } = useWorkbenchRuntime();
  const job = useWorkbenchStore((state) => state.server.job ?? null);
  if (!job) return null;
  const percent = job.of > 0 ? Math.min(100, Math.round((job.done / job.of) * 100)) : 0;
  return (
    <div
      className="backup-jobs"
      role="status"
      aria-live="polite"
      style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 10px" }}
    >
      <span className="backup-jobs-label">
        {job.label || job.kind} · {job.done}/{job.of}
      </span>
      <progress value={job.done} max={Math.max(job.of, 1)} aria-label={`${percent}%`} />
      {job.status === "running" || job.status === "stopping" ? (
        <button className="btn" onClick={() => ask("backup", { what: "filesStop" })}>
          Stop
        </button>
      ) : null}
      {job.resumable ? (
        <button className="btn" onClick={() => ask("backup", { what: "restoreContinue" })}>
          Continue restore
        </button>
      ) : null}
      {job.outcome ? <span className="backup-jobs-outcome">{job.outcome}</span> : null}
    </div>
  );
}
