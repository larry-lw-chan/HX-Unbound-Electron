// Pure view model for the Art packs tab: the one sentence, the choice, the table and its asks.

import { CHOICES, GEAR, GROUPS, PACKS, list, mb, plural, provenance, sendTime, slotWords } from './words.js';
import { floorCell, pcCell } from './cells.js';
import { sheetView } from './connection.js';

// The view of a state: every word, each button's ask. local: this page's own {confirm, sheet, changed, applyAsk}.
export function packsView(s, local) {
  s = s || {}; local = local || {};
  const rows = s.rows || [], f = s.floor || {}, h = s.headline || {key: 'reading'}, art = s.art || null;
  const choice = s.choice || 'helix-3d', want = choice === 'real-named' ? 'named' : choice === 'real-plain' ? 'plain' : null;
  const sends = s.sends || {}, row = id => rows.find(r => r.id === id) || {};
  const mineCount = (row('capture-set').mine || {}).count || 0;      // (this PC's NAM captures)
  const downloading = !!(art && art.running);
  const canSend = !!s.can_send;
  const canRead = !!(s.connection && s.connection.can_read);
  // (without the full-size capture pictures a send waits: it never sends the small icons instead)
  const capReady = s.captures_ready !== false;
  const send = {do: 'confirm', label: 'Update your Floor', sub: capReady ? sendTime(sends.minutes) : 'Download Gear art for captures first', disabled: !canSend || !capReady};
  const what = () => {
    const o = sends.overlay, parts = [o ? GEAR[o.variant] + (o.count ? ' (' + o.count + ' pictures)' : '') : '3D renders'];
    if (sends.captures) parts.push(plural(sends.captures, 'capture picture'));
    if (sends.scenes) parts.push(plural(sends.scenes, 'scene'));
    return list(parts);
  };
  const missing = () => {
    const bits = [];
    if (h.set) bits.push(h.set.older ? 'the new capture picture set' : 'the other ' + plural(h.set.of - h.set.floor, 'capture picture'));
    else if ((h.slots || []).length) bits.push(plural(h.slots.length, 'capture picture'));
    if (h.scenes) bits.push(plural(h.scenes, 'new scene'));
    return bits;
  };
  let card;
  switch (h.key) {
    case 'reading':
      card = {calm: true, title: 'Reading what is on your Floor…', line: ''}; break;
    case 'error':
      card = {calm: true, title: 'Art packs could not read the pictures on this PC.', line: h.message || ''}; break;
    case 'no-tools':
      card = {calm: true, title: 'HX Edit Unbound can’t reach your Floor from this PC.',
              line: 'The tools that talk to the Floor are missing here. Floor connection says what to do.',
              quiet: {do: 'sheet', label: 'Floor connection…'}}; break;
    case 'unsupported':
      card = {calm: true, title: 'Your Floor’s firmware doesn’t support Art packs.',
              line: 'HX Unbound found your Floor, but its firmware can’t say which pictures it has. Build a new HX Unbound firmware with the firmware builder and flash it as before; then HX Edit reads your Floor each time it starts.',
              quiet: {do: 'sheet', label: 'Floor connection…'}}; break;
    case 'not-connected':
      card = {calm: true, title: 'Your Floor wasn’t connected when HX Edit Unbound started.',
              line: 'It reads the Floor at every start, while HX Edit isn’t holding its USB link. Turn the Floor on and plug it in, then check again.' +
                    (h.record ? ' Below is what this PC last sent.' : ''),
              quiet: {do: 'check', label: 'Check the Floor now', disabled: !canRead}}; break;
    case 'never-read':
      card = {calm: true, title: 'HX Edit hasn’t read your Floor yet.',
              line: 'It reads the Floor at every start, while HX Edit isn’t holding its USB link.',
              quiet: s.connection && s.connection.can_read === false ? {do: 'sheet', label: 'Floor connection…'} : {do: 'check', label: 'Check the Floor now', disabled: !canRead}}; break;
    case 'partial':
      card = {title: 'A send to your Floor stopped part way.', line: 'It picks up where it left off. Until it finishes, your Floor shows no gear pictures.',
              primary: {do: 'confirm', label: 'Resume', sub: capReady ? 'HX Edit closes meanwhile' : 'Download Gear art for captures first', disabled: !canSend || !capReady}}; break;
    case 'need-download': {
      const p = row('real-' + h.variant).pc || {};
      card = {title: 'You chose ' + GEAR[h.variant] + ', but its pictures aren’t on this PC.',
              line: 'Until then HX Edit and your Floor show 3D renders under real names. Download the pack (' + mb(p.size || 246e6) + ' MB), then update your Floor.',
              primary: downloading ? {do: 'artStop', label: 'Stop download', sub: p.state === 'unpacking' ? 'Unpacking…' : 'Downloading ' + mb(p.done) + ' of ' + mb(p.total) + ' MB'}
                                   : {do: 'artGet', variant: h.variant, label: 'Download ' + GEAR[h.variant], sub: mb(p.size || 246e6) + ' MB from HX Unbound Art'}};
      break;
    }
    case 'need-captures': {
      const p = row('capture-set').pc || {};
      card = {title: 'Gear art for captures isn’t on this PC.',
              line: 'Your Floor shows each NAM capture with one of its full-size pictures. Without them HX Edit would send the small icons, blown up, so a send waits for them. Download it (' + mb(p.size || 36e6) + ' MB), then update your Floor.',
              primary: downloading ? {do: 'artStop', label: 'Stop download', sub: p.state === 'unpacking' ? 'Unpacking…' : 'Downloading ' + mb(p.done) + ' of ' + mb(p.total) + ' MB'}
                                   : {do: 'artGet', variant: 'captures', label: 'Download Gear art for captures', sub: mb(p.size || 36e6) + ' MB from HX Edit Unbound'}};
      break;
    }
    case 'unknown':
      card = f.store === null
        ? {title: 'HX Edit can’t tell what’s on your Floor.',
           line: 'Your Floor answered, but it keeps no record of its packs and its pictures couldn’t be read. One send puts this PC’s choice on it, and from then on HX Edit knows.',
           primary: Object.assign({}, send, {label: 'Send to your Floor'})}
        : {title: 'Your Floor has pictures HX Edit didn’t send.',
           line: 'They came from another PC or an older version, so HX Edit can’t tell which packs they are. One send puts this PC’s choice on it, and from then on HX Edit knows.',
           primary: Object.assign({}, send, {label: 'Send to your Floor'})}; break;
    case 'no-store':
      card = {title: 'Your Floor has no pictures yet.',
              line: 'One send puts every gear picture, capture picture and scene on it. After that, a background change takes seconds.',
              primary: Object.assign({}, send, {label: 'Send to your Floor'})}; break;
    case 'floor-ahead':
      card = {title: 'Your Floor shows real gear. HX Edit shows 3D renders.',
              line: 'Show gear as is ' + (CHOICES.find(c => c[0] === choice) || ['', ''])[1] + '. Switch HX Edit to ' + GEAR[h.floor] + ', or put 3D renders back on the Floor.',
              primary: {do: 'use', choice: 'real-' + h.floor, label: 'Use real gear in HX Edit'},
              quiet: {do: 'confirm', label: 'Put 3D renders on the Floor', disabled: !canSend}}; break;
    case 'gear-behind': {
      const more = missing();
      card = {title: h.floor === '3d' ? 'HX Edit shows real gear. Your Floor still shows 3D renders.' : 'HX Edit shows ' + GEAR[h.now] + '. Your Floor shows ' + GEAR[h.floor] + '.',
              line: 'Show gear as is ' + GEAR[h.now] + ', so both should show it. The pack is on this PC but not on the Floor yet.' + (more.length ? ' ' + list(more) + ' go with it.' : ''),
              primary: send};
      break;
    }
    case 'set-missing': {
      // (a Floor sent before the whole capture picture set: one send puts all of it there, then a capture needs only a look)
      const older = (h.slots || []).length;
      card = {title: h.older ? 'Your Floor has an older set of capture pictures.' : 'Your Floor has ' + h.floor + ' of the ' + h.of + ' capture pictures.',
              line: 'Update your Floor once to put all ' + h.of + ' there. After that, a new capture only ever needs Apply now, in seconds.' +
                    (older ? ' ' + (older === mineCount && older > 1 ? 'All ' + older + ' capture slots' : slotWords(h.slots)) +
                             ' get the new pictures with it.' : '') +
                    (h.scenes ? ' ' + plural(h.scenes, 'new scene') + ' go with it.' : ''),
              primary: Object.assign({}, send, {label: 'Update your Floor once'})};
      break;
    }
    case 'needs-send': {
      // (the Floor's own answer to a look: the picture isn't there. Said once, calmly: one send, never a warning)
      const slots = h.slots || [];
      card = {calm: true, title: (slots.length ? slotWords(slots) + (slots.length === 1 ? '’s picture isn’t' : '’ pictures aren’t') : 'A capture picture isn’t') + ' on your Floor.',
              line: 'Apply now can only link pictures your Floor holds. One Update your Floor puts ' + (slots.length === 1 ? 'it' : 'them') + ' there; until then the slot keeps its picture.',
              quiet: Object.assign({}, send)};
      break;
    }
    case 'pictures-behind': {
      // (a slot whose picture differs from this PC's: an older picture on the Floor, or a capture given a new one here)
      const slots = h.slots || [], all = mineCount;
      const older = slots.length ? 'older capture pictures' : '', scenes = h.scenes ? plural(h.scenes, 'new scene') : '';
      card = {title: older && scenes ? 'Your Floor has older capture pictures and is missing ' + scenes + '.'
                                     : older ? 'Your Floor has older capture pictures.' : 'Your Floor is missing ' + scenes + '.',
              line: (slots.length ? (slots.length === all && all > 1 ? 'All ' + all + ' capture slots show'
                                     : slots.length === 1 ? 'Slot ' + slots[0] + ' shows'
                                     : 'Slots ' + list(slots.length > 6 ? slots.slice(0, 6).concat([(slots.length - 6) + ' more']) : slots) + ' show') +
                                    ' a different picture than this PC’s.' : '') +
                    (h.scenes ? (slots.length ? ' ' : '') + 'New scenes came with this version of HX Edit Unbound.' : ''),
              primary: send};
      break;
    }
    case 'names':
      card = {calm: true, title: 'Your Floor was built with ' + (h.floor === 'real' ? 'real' : 'Helix') + ' names.',
              line: 'HX Edit shows ' + (h.floor === 'real' ? 'Helix' : 'real') + ' names. The Floor can’t switch its names yet: they come with the firmware build. The pictures are the same on both.'}; break;
    default: {
      // (a Floor with the whole capture picture set holds all of them; one from before the set, just this PC's captures')
      const set = row('capture-set').floor || {};
      const n = set.state === 'on' && set.count ? set.count : mineCount, sc = (row('scenes').pc || {}).count || 0, where = provenance(f);
      // (a capture whose picture the Floor holds goes there by itself at close: every picture is there, nothing to do)
      card = {calm: true, title: (h.links || []).length ? 'Your Floor has every picture HX Edit shows.' : 'HX Edit and your Floor show the same pictures.',
              line: (want ? GEAR[want] : '3D renders') + ', ' + plural(n, 'capture picture') + ' and ' + plural(sc, 'scene') + '.' + (where ? ' ' + where[0].toUpperCase() + where.slice(1) + '.' : ''),
              quiet: {do: 'confirm', label: 'Send everything again', disabled: !canSend}};
    }
  }
  // (a finished send the Floor shows only after a restart: said calmly until it restarts, or the player says they did)
  if (s.restart) card.restart = {text: 'Restart your Floor to see the new pictures: turn it off and on once.', link: {do: 'restarted', label: 'Done'}};
  if ((s.notes || []).includes('names')) card.note = 'Your Floor was built with ' + (f.names === 'real' ? 'real' : 'Helix') + ' names. It can’t switch them yet.';
  if (local.applyAsk) {
    card = {title: 'Apply now?', confirm: true,
            line: 'HX Edit closes for a few seconds while your Floor takes the look, then opens again by itself.',
            line2: 'Save your preset first.',
            primary: {do: 'apply', label: 'Close HX Edit and apply'}, quiet: {do: 'cancel', label: 'Not now'}};
  }
  if (local.confirm) {
    card = {title: 'Update your Floor?', confirm: true,
            line: what() + ' go to the Floor. It takes ' + (sends.minutes ? 'about ' + sends.minutes + ' minutes' : 'a while') + ', because the Floor’s USB link is slow. Until it finishes, the Floor shows no gear pictures. When it’s done, turn your Floor off and on to see them.',
            line2: 'HX Edit has to close while it runs, and opens again by itself. Save your preset first.',
            primary: {do: 'send', label: 'Close HX Edit and send'}, quiet: {do: 'cancel', label: 'Not now'}};
  }

  // Show gear as: four choices, one setting (the names and the pictures together)
  const picked = local.choice || choice;          // (a click shows at once; the launcher's state follows)
  const choiceView = {options: CHOICES.map(([id, label]) => ({id, label, on: id === picked})),
                      hint: local.changed ? 'HX Edit shows the new names and pictures the next time it starts.' : 'One choice for names and pictures, in HX Edit and on the Floor.'};

  // The table
  const floorHead = provenance(f);
  const tableRows = rows.map(r => {
    const [title, words, thumb] = PACKS[r.id] || [r.id, '', 'ap-r3d'];
    const blurb = r.id === 'capture-set' ? (r.count || 108) + words : words;
    const tag = r.kind === 'gear' && r.in_use ? (r.pc && r.pc.state === 'not-downloaded' ? 'In use · not downloaded' : 'In use') : '';
    return {id: r.id, group: GROUPS[r.group] || '', title, blurb, thumb, tag, pc: pcCell(r), floor: floorCell(r, f, {canSend, capReady})};
  });
  return {card, choice: choiceView, rows: tableRows, floorHead,
          foot: 'Real gear comes from HX Unbound Art, Gear art for captures from HX Edit Unbound. Nothing downloads until you ask.',
          check: {do: 'check', label: 'Check the Floor again', disabled: !canRead},
          sheet: local.sheet ? sheetView(s) : null, busy: downloading};
}
