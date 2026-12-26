// A non-modal status line. The caller decides when it says something; Toast only renders it.
export default function Toast({text = '', onDismiss}) {
  if (!text) return null;
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {onDismiss ? <button type="button" className="toast-close" aria-label="Dismiss" onClick={onDismiss}>×</button> : null}
    </div>
  );
}
