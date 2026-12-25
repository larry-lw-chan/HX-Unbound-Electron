// The compact Floor chip component: draws the chipView model and forwards its asks.

import { make } from './dom.js';
import { chipView } from './chip-view.js';

export function FloorChip(send, options) {
  options = options || {};
  const el = make('span', 'fchip');
  const local = {applyAsk: false};
  const api = {el, state: null};
  function draw() {
    const v = chipView(api.state, local);
    el.hidden = !v;
    if (!v) { el.replaceChildren(); el.className = 'fchip'; return; }
    el.className = 'fchip ' + v.tone + ((v.actions || []).length ? '' : ' plain');
    const words = make('span');
    if (v.lead) words.append(make('b', '', v.lead));
    if (v.rest) words.append(make('span', '', v.rest));
    const kids = [make('i'), words];
    for (const a of v.actions || []) {
      const b = make('button', a.link ? 'fchip-link' : a.ghost ? 'ap-ghost' : '', a.label);
      b.disabled = !!a.disabled;
      b.onclick = () => {
        if (a.do === 'applyAsk') { local.applyAsk = true; draw(); return; }
        if (a.do === 'cancel') { local.applyAsk = false; draw(); return; }
        if (a.do === 'packs') { if (options.openPacks) options.openPacks(); return; }
        if (a.do === 'apply') { local.applyAsk = false; draw(); }
        send(a.do);
      };
      kids.push(b);
    }
    el.replaceChildren(...kids);
  }
  api.set = state => { api.state = state || null; local.applyAsk = local.applyAsk && !!(state && state.chip && ['look', 'linking'].includes(state.chip.key)); draw(); };
  draw();
  return api;
}
