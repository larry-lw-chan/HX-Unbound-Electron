// The Art packs table's per-pack cells: this PC's copy and the Floor's copy of each pack.

import { day, goesWords, mb, plural } from './words.js';

export const variantOf = r => r.id === 'capture-set' ? 'captures' : r.id.slice(5);     // (artGet: "named", "plain" or "captures")
export function pcCell(r) {
  const p = r.pc || {};
  switch (p.state) {
    case 'built-in': return {tone: 'ok', text: r.id === 'scenes' ? p.count + ' built in' : 'Built in'};
    case 'count': return {tone: p.count ? 'ok' : 'none', text: plural(p.count || 0, 'picture')};
    case 'installed': return {tone: 'ok', text: 'Installed', small: (p.date ? ' · ' + day(p.date + 'T12:00:00') : '') + ' · ' + mb(p.size) + ' MB'};
    case 'downloading': return {tone: 'wait', text: 'Downloading', small: mb(p.done) + ' of ' + mb(p.total) + ' MB', bar: p.total ? p.done / p.total : 0,
                                action: {do: 'artStop', label: 'Stop', ghost: true}};
    case 'unpacking': return {tone: 'wait', text: 'Unpacking…'};
    case 'failed': return {tone: 'wait', text: 'Download didn’t finish.', small: p.error ? ' ' + p.error : '', action: {do: 'artGet', variant: variantOf(r), label: 'Try again'}};
    case 'not-downloaded': return {tone: r.id === 'capture-set' && r.in_use ? 'wait' : 'none', text: 'Not downloaded',
                                   small: ' · ' + mb(p.size) + ' MB', action: {do: 'artGet', variant: variantOf(r), label: 'Download'}};
    default: return {tone: 'none', text: ''};
  }
}
// This PC's NAM captures, after a capture pack's own words in its Floor cell: how many are linked, and what is left
// (amber, on a line of its own, with its button). A capture whose picture the Floor holds is not left: its link goes
// with the look at close (or the next start), so it is a quiet line with "or now", never amber. {small, warn, note,
// link, action} or null.
export function mineWords(m, o) {
  const n = (m && m.count) || 0;
  if (!n || !m.state || m.state === 'partial') return null;
  if (m.state === 'unknown') return m.why === 'no-art' ? {small: ' · can’t compare your captures here'} : null;
  const which = sl => sl.length === 1 ? 'slot ' + sl[0] : plural(sl.length, 'capture');
  const pictures = sl => sl.length === 1 ? 'slot ' + sl[0] + '’s picture' : plural(sl.length, 'capture') + '’ pictures';
  const linked = k => k === n ? (n === 1 ? ' · your capture linked' : ' · all ' + n + ' of your captures linked')
                              : k > 0 ? ' · ' + k + ' of your ' + plural(n, 'capture') + ' linked' : '';
  const update = {do: 'confirm', label: 'Update your Floor', disabled: !o.canSend || !o.capReady};
  const needs = m.needs_send || [], slots = m.slots || [], links = m.links || [];
  if (needs.length) return {small: linked(n - needs.length), warn: pictures(needs) + ' not on the Floor yet', action: update};
  if (slots.length) return {small: linked(n - slots.length - links.length), warn: which(slots) + ' changed', action: update};
  if (links.length) return {small: ' · ' + plural(n, 'capture'), note: goesWords(links), link: {do: 'applyAsk', label: 'or now', disabled: !o.canSend}};
  return {small: linked(n)};
}
export function floorCell(r, f, o) {
  let c = r.floor || {};
  const grey = c.stale ? 'off' : null;
  // (a picture of the set the Floor said it lacks: the set is not all there, whatever was read; how much is, not known.
  // floor_send.packs_state decides it: set_short)
  if (r.kind === 'set' && c.state === 'on' && (r.mine || {}).set_short) c = Object.assign({}, c, {state: 'not-on', have: null, of: r.count || c.count});
  o = o || {};
  switch (c.state) {
    case 'on':
      if (r.kind === 'set') {
        const m = mineWords(r.mine, o) || {};
        return {tone: grey || (m.warn ? 'wait' : 'ok'), text: (c.count || '') + ' on the Floor', small: m.small, warn: m.warn, note: m.note, link: m.link, action: m.action};
      }
      if (r.id === 'scenes') return {tone: grey || 'ok', text: (c.count || '') + ' on the Floor'};
      if (r.id === '3d') return {tone: grey || 'ok', text: 'On the Floor', small: c.showing ? ' · showing now' : ' · fills in the gaps'};
      return {tone: grey || 'ok', text: 'On the Floor', small: (c.count ? ' · ' + c.count + ' pictures' : '') + ' · showing now'};
    case 'not-on':
      if (r.kind === 'set' && c.of && c.have === null) {
        // (the Floor said a picture is not on it: it lacks part of the set, how much is not known here)
        const m = mineWords(r.mine, o) || {};
        return {tone: grey || 'wait', text: 'Not all ' + c.of + ' on the Floor', small: m.small, warn: m.warn,
                action: m.action || {do: 'confirm', label: 'Update your Floor', disabled: !o.canSend || !o.capReady}};
      }
      if (r.kind === 'set' && c.of) return {tone: grey || 'wait', text: (c.have || 0) + ' of ' + c.of + ' on the Floor',
                                            small: c.older ? ' · an older set · Update your Floor once' : ' · Update your Floor once to add the rest',
                                            action: {do: 'confirm', label: 'Update your Floor', disabled: !o.canSend || !o.capReady}};
      if (r.id === 'scenes' && c.new) return {tone: grey || 'wait', text: plural(c.new, 'new scene'), small: ' · not on the Floor yet'};
      return r.in_use ? {tone: grey || 'wait', text: 'Not on the Floor'} : {tone: 'none', text: 'Not on the Floor'};
    case 'partial': return {tone: grey || 'wait', text: 'Part way', small: ' · the send stopped'};
    case 'unknown':
      return f.source === 'unknown' ? {tone: 'none', text: 'Can’t tell', small: ' · sent from another PC or an older version'}
                                    : {tone: 'none', text: 'Not read yet'};
    default: return {tone: 'none', text: ''};
  }
}
