// Pure view model for the compact Floor chip shown beside the other Floor look tabs.

import { goesWords, list, plural } from './words.js';

// Which chip line, from the same state
export function chipView(s, local) {
  const c = s && s.chip;
  if (!c) return null;
  local = local || {};
  if (local.applyAsk) return {tone: 'wait', lead: 'HX Edit closes for a few seconds', rest: '', actions: [{do: 'apply', label: 'Apply now'}, {do: 'cancel', label: 'Not now', ghost: true}]};
  const what = () => {
    const bits = [];
    if ((c.slots || []).length) bits.push(plural(c.slots.length, 'capture picture'));
    if (c.scenes) bits.push(plural(c.scenes, 'new scene'));
    if (c.why === 'set-missing' && c.set) return c.set.older ? 'an older capture picture set' : 'the other ' + plural(c.set.of - c.set.floor, 'capture picture');
    return {'need-download': 'pack not downloaded', 'need-captures': 'Gear art for captures not downloaded', unknown: 'can’t tell what’s on it', 'no-store': 'no pictures yet',
            'floor-ahead': 'it shows real gear', 'gear-behind': 'gear pictures'}[c.why] || list(bits) || 'pictures';
  };
  switch (c.key) {
    case 'look': return c.first
      // (a record rebuilt from the Floor's manifest: HX Edit does not know the Floor's look, so it goes only when asked)
      ? {tone: 'wait', lead: 'Floor’s look not known here', rest: ' · Apply now sends this one', actions: [{do: 'applyAsk', label: 'Apply now', disabled: !(s && s.can_send)}]}
      : {tone: 'wait', lead: 'Look changed', rest: ' · goes to the Floor when you close', actions: [{do: 'applyAsk', label: 'Apply now', disabled: !(s && s.can_send)}]};
    case 'linking': {
      const sl = c.links || [];
      return {tone: 'ok', lead: '', rest: goesWords(sl).replace(/^s/, 'S').replace(' when you close HX Edit', ' when you close'),
              actions: [{do: 'applyAsk', label: 'or now', link: true, disabled: !(s && s.can_send)}]};
    }
    case 'behind': return {tone: 'wait', lead: 'Floor is behind', rest: ' · ' + what(), actions: [{do: 'packs', label: 'Art packs'}]};
    case 'stopped': return {tone: 'wait', lead: 'Send stopped', rest: '', actions: [{do: 'packs', label: 'Resume'}]};
    case 'needs-send': return {tone: 'wait', lead: '', rest: ((c.slots || []).length ? (c.slots.length === 1 ? 'Slot ' + c.slots[0] + '’s picture' : plural(c.slots.length, 'capture') + '’ pictures') : 'A capture picture') + ' not on the Floor yet', actions: [{do: 'packs', label: 'Art packs', ghost: true}]};
    case 'not-connected': return {tone: 'off', lead: '', rest: 'Floor not connected'};
    case 'unsupported': return {tone: 'off', lead: '', rest: 'Floor firmware without Art packs'};
    case 'never-read': return {tone: 'off', lead: '', rest: 'Floor not read yet'};
    default: return s.restart ? {tone: 'ok', lead: 'Restart your Floor', rest: ' to see the new pictures'}
                              : {tone: 'ok', lead: 'Floor up to date', rest: c.source === 'record' ? (c.from_floor ? ' · as last read' : ' · as last sent') : ''};
  }
}
export const tabDot = s => !!(s && s.chip && ['behind', 'stopped'].includes(s.chip.key));
