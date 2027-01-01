// Check for Updates dialog: the current version, the release text and the approved release pages that
// may be opened in the player's own browser. There is no download or install action here.

import type { UpdateCheckResult } from "../../../../shared/types/updates";

export interface UpdateDialogProps {
  /** The latest Check for Updates answer. */
  result: UpdateCheckResult;
  /** Opens an approved release page through the host. */
  onOpenPage?: (url: string) => void;
  /** Dismisses the dialog. */
  onClose?: () => void;
}

/** Renders the update answer: release text, its notes, the approved pages and any failure. */
export default function UpdateDialog({ result, onOpenPage, onClose }: UpdateDialogProps) {
  return (
    <div className="update-dialog" role="dialog" aria-modal="true" aria-label="Check for Updates">
      <h3>Check for Updates</h3>
      <p>{result.text || `You have HX Edit Unbound ${result.current}.`}</p>
      {result.error ? (
        <p className="update-error" role="alert">
          {result.error}
        </p>
      ) : null}
      {result.detail ? <pre className="update-detail">{result.detail}</pre> : null}
      {result.pages.length > 0 ? (
        <ul className="update-pages">
          {result.pages.map((page) => (
            <li key={page.url}>
              <button className="btn" onClick={() => onOpenPage?.(page.url)}>
                {page.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {onClose ? (
        <button className="btn" onClick={onClose}>
          Close
        </button>
      ) : null}
    </div>
  );
}
