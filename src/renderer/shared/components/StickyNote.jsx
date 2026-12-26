import { createPortal } from 'react-dom';

// A word that stays until the player presses OK. It is portalled to the body (the layout's modal
// layering and the docked tool's step-aside check both look for body-level notices).
export default function StickyNote({text = '', onDismiss}) {
  if (!text) return null;
  return createPortal(
    <div className="sticky" role="alert">
      <span>{text}</span>
      <button className="btn sm" onClick={onDismiss}>OK</button>
    </div>,
    document.body,
  );
}
