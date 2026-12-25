// The Art packs tab component: draws the packsView model and handles its local confirmations.

import { make, status } from './dom.js';
import { packsView } from './packs-view.js';

export function ArtPacks(send, options) {
  options = options || {};
  const el = make('div', 'apk');
  const local = {confirm: false, applyAsk: false, sheet: false, changed: false, choice: null};
  const btn = (a, primary) => {
    const cls = options.button ? options.button + (primary ? ' pri' : '') : 'ap-btn' + (primary ? ' ap-pri' : '') + (a.ghost || primary === false ? ' ap-ghost' : '');
    const b = make('button', cls, a.label);
    if (options.button && primary) b.style.setProperty('--c', '176 112 224');
    b.disabled = !!a.disabled;
    b.onclick = () => act(a);
    return b;
  };
  function act(a) {
    if (a.do === 'confirm') { local.confirm = true; local.applyAsk = false; draw(); return; }
    if (a.do === 'applyAsk') { local.applyAsk = true; local.confirm = false; draw(); return; }
    if (a.do === 'cancel') { local.confirm = local.applyAsk = false; draw(); return; }
    if (a.do === 'apply') { local.applyAsk = false; draw(); send('apply'); return; }
    if (a.do === 'sheet') { local.sheet = !local.sheet; draw(); return; }
    if (a.do === 'send') { local.confirm = false; draw(); send('send'); return; }
    if (a.do === 'use') { local.changed = true; local.choice = a.choice; draw(); send('use', {choice: a.choice}); return; }
    if (a.do === 'artGet') { send('artGet', {variant: a.variant}); return; }
    send(a.do);
  }
  const api = {el, state: null};
  function draw() {
    const v = packsView(api.state || null, local), parts = [];
    // the one sentence and its one button
    const card = make('div', 'ap-card' + (v.card.calm ? ' calm' : ''));
    card.append(make('h3', '', v.card.title));
    if (v.card.line) card.append(make('p', '', v.card.line));
    if (v.card.line2) card.append(make('p', '', v.card.line2));
    if (v.card.restart) {
      const note = make('div', 'ap-note ap-restart', v.card.restart.text), done = make('button', 'ap-link', v.card.restart.link.label);
      done.onclick = () => act(v.card.restart.link);
      note.append(done);
      card.append(note);
    }
    if (v.card.note) card.append(make('div', 'ap-note', v.card.note));
    if (v.card.primary || v.card.quiet) {
      const box = make('div', 'ap-act');
      if (v.card.confirm) {
        const row = make('div', 'ap-pair');
        row.append(btn(v.card.quiet, false), btn(v.card.primary, true));
        box.append(row);
      } else {
        if (v.card.primary) box.append(btn(v.card.primary, true));
        if (v.card.primary && v.card.primary.sub) box.append(make('small', '', v.card.primary.sub));
        if (v.card.quiet) box.append(btn(Object.assign({ghost: true}, v.card.quiet), false));
      }
      card.append(box);
    }
    parts.push(card);
    // Show gear as
    const choice = make('div', 'ap-choice'), seg = make('div', 'ap-seg');
    seg.setAttribute('role', 'radiogroup');
    for (const o of v.choice.options) {
      const b = make('button', o.on ? 'on' : '', o.label);
      b.setAttribute('aria-checked', String(o.on)); b.setAttribute('role', 'radio');
      b.onclick = () => { if (!o.on) act({do: 'use', choice: o.id}); };
      seg.append(b);
    }
    choice.append(make('span', '', 'Show gear as'), seg, make('span', 'ap-hint', v.choice.hint));
    parts.push(choice);
    // every pack, on this PC and on the Floor
    if (v.rows.length) {
      const table = make('div', 'ap-table'), head = make('div', 'ap-row head');
      const fh = make('div', '', 'On your Floor');
      if (v.floorHead) fh.append(make('small', '', v.floorHead));
      head.append(make('div', '', 'Pack'), make('div', '', 'On this PC'), fh);
      table.append(head);
      let group = null;
      for (const r of v.rows) {
        if (r.group && r.group !== group) { group = r.group; table.append(make('div', 'ap-grp', group)); }
        const row = make('div', 'ap-row'), pack = make('div', 'ap-pack'), th = make('span', 'ap-th ' + r.thumb), words = make('span');
        if (r.thumb !== 'ap-scn') th.append(make('i'), make('i'), make('i'));
        const name = make('b', '', r.title);
        words.append(name);
        if (r.tag) words.append(make('span', 'ap-tag', r.tag));
        words.append(make('small', '', r.blurb));
        pack.append(th, words);
        const pc = make('div'), fl = make('div');
        pc.append(make('span', 'ap-cell-head', 'On this PC'), status(r.pc.tone, r.pc.text, r.pc.small));
        if (r.pc.bar !== undefined) { const bar = make('span', 'ap-bar'), fill = make('i'); fill.style.setProperty('width', Math.round(100 * r.pc.bar) + '%'); bar.append(fill); pc.append(bar); }
        if (r.pc.action) { pc.append(make('span', 'ap-sp')); pc.append(btn(Object.assign({}, r.pc.action), r.pc.action.ghost ? false : undefined)); }
        const st = status(r.floor.tone, r.floor.text, r.floor.small, r.floor.warn);
        if (r.floor.note) {                     // (a quiet line: what happens by itself, and "or now")
          const quiet = make('small', 'ap-quiet', r.floor.note);
          if (r.floor.link) { const link = make('button', 'ap-link', r.floor.link.label); link.disabled = !!r.floor.link.disabled; link.onclick = () => act(r.floor.link); quiet.append(link); }
          st.append(quiet);
        }
        fl.append(make('span', 'ap-cell-head', 'On your Floor'), st);
        if (r.floor.action) { fl.append(make('span', 'ap-sp')); fl.append(btn(Object.assign({}, r.floor.action), r.floor.action.ghost ? false : undefined)); }
        row.append(pack, pc, fl);
        table.append(row);
      }
      parts.push(table);
    }
    // the foot: where packs come from; reading the Floor again; what the connection needs
    const foot = make('div', 'ap-foot'), check = make('button', 'ap-link', v.check.label), conn = make('button', 'ap-link', 'Floor connection…');
    check.disabled = v.check.disabled; check.onclick = () => act(v.check);
    conn.onclick = () => act({do: 'sheet'});
    foot.append(make('span', '', v.foot), make('span', 'ap-sp'), check, conn);
    parts.push(foot);
    if (v.sheet) {
      const sheet = make('div', 'ap-sheet'), h = make('h4', '', v.sheet.title), dl = make('dl'), close = make('button', 'ap-link', 'Close');
      close.onclick = () => act({do: 'sheet'});
      h.append(make('span', 'ap-sp'), close);
      for (const [k, w] of v.sheet.items) dl.append(make('dt', '', k), make('dd', '', w));
      sheet.append(h, dl);
      parts.push(sheet);
    }
    el.replaceChildren(...parts);
  }
  api.set = state => {
    if (state && api.state && state.choice !== api.state.choice) local.changed = true;
    if (state && state.choice === local.choice) local.choice = null;
    api.state = state || null; draw();
  };
  api.refresh = () => send('refresh');
  draw();
  send('refresh');
  return api;
}
