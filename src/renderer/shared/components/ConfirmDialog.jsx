import { createPortal } from 'react-dom';

// The page's modal question. The parent owns the pending question and passes its labels and
// handlers here; it is portalled to the body so it sits above every layout (a docked HX Edit
// tool window steps aside for body-level `.modal` elements).
export default function ConfirmDialog({
  open = true, title = '', message = '', confirmLabel = 'OK', cancelLabel = 'Cancel',
  onConfirm, onCancel, children, wide = false,
}) {
  if (!open) return null;
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true" aria-label={title || 'Confirm'}>
      <div className={wide ? 'wide' : ''}>
        {title ? <h3>{title}</h3> : null}
        {message ? <p>{message}</p> : null}
        {children}
        <div className="btnrow">
          {onCancel ? <button className="btn" type="button" onClick={onCancel}>{cancelLabel}</button> : null}
          <button className="btn pri" type="button" style={{'--c': '176 112 224'}}
            onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
