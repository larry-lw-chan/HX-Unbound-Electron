import { useEffect, useState } from 'react';
import { chipView } from '../../../floor_packs/chip-view.js';

// The compact Floor status chip, rendered from chipView(). It only keeps its own Apply-now
// confirmation; every other click is the page's floor ask.
export default function FloorChip({send, state, onOpenPacks, id, className = ''}) {
  const [applyAsk, setApplyAsk] = useState(false);
  useEffect(() => {
    if (applyAsk && !(state && state.chip && ['look', 'linking'].includes(state.chip.key))) setApplyAsk(false);
  }, [state, applyAsk]);
  const v = chipView(state || null, {applyAsk});
  if (!v) return null;
  const act = action => {
    if (action.do === 'applyAsk') { setApplyAsk(true); return; }
    if (action.do === 'cancel') { setApplyAsk(false); return; }
    if (action.do === 'packs') { if (onOpenPacks) onOpenPacks(); return; }
    if (action.do === 'apply') setApplyAsk(false);
    send(action.do);
  };
  return (
    <span id={id} className={('fchip ' + v.tone + ((v.actions || []).length ? '' : ' plain') + ' ' + className).trim()}>
      <i />
      <span>
        {v.lead ? <b>{v.lead}</b> : null}
        {v.rest ? <span>{v.rest}</span> : null}
      </span>
      {(v.actions || []).map((action, index) => (
        <button key={index} disabled={!!action.disabled}
          className={action.link ? 'fchip-link' : action.ghost ? 'ap-ghost' : ''}
          onClick={() => act(action)}>{action.label}</button>
      ))}
    </span>
  );
}
