// Legacy imperative controller for the Focus View DOM. The React page mounts this shell after rendering.
import { ArtPacks, FloorChip, tabDot } from '../floor_packs/index.js';

export function initFocusView() {

'use strict';
const $ = id => document.getElementById(id);
const app = $('app'), scene = $('scene');
const host = window.hxWebview;
const plates = [$('plateA'), $('plateB')];
let catalog = null, state = null, plateOn = 0, shownPicture = '', shownKey = '', visible = !host;

const ask = (name, value) => { if (host) host.postMessage(JSON.stringify({name, value: value === undefined ? null : value})); };
// The classic pane_controls.js reads these page-level names. Modules do not put top-level lets on window.
Object.defineProperties(window, {
  catalog: { configurable: true, get: () => catalog },
  state: { configurable: true, get: () => state },
  ask: { configurable: true, get: () => ask },
});

// ---- pictures: the gear is cut to its own outline, so it can stand on the scene's floor -------------
const cut = new Map();                                    // url -> Promise<{canvas, w, h} | null>
function picture(url) {
  if (!cut.has(url)) cut.set(url, new Promise(resolve => {
    const img = new Image();
    // Electron serves these files same-origin under hxapp://app/. Setting crossOrigin makes Chromium request them
    // in CORS mode, which this custom protocol's response does not satisfy, so the picture errors out. Without it,
    // the same-origin image draws on the canvas and its pixels can still be read for the outline cut.
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight, canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const pen = canvas.getContext('2d', {willReadFrequently: true});
      pen.drawImage(img, 0, 0);
      let box = [0, 0, w, h];
      try {
        const data = pen.getImageData(0, 0, w, h).data;
        let l = w, t = h, r = -1, b = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 12) {
          if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
        }
        if (r >= l && b >= t) box = [l, t, r - l + 1, b - t + 1];
      } catch (_) { /* a picture the page may not read is shown whole */ }
      const out = document.createElement('canvas');
      out.width = box[2]; out.height = box[3];
      out.getContext('2d').drawImage(canvas, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]);
      resolve({canvas: out, w: box[2], h: box[3]});
    };
    img.onerror = () => resolve(null);
    img.src = url;
  }));
  return cut.get(url);
}
async function firstPicture(urls) {
  for (const url of urls || []) { const found = await picture(url); if (found) return found; }
  return null;
}
function paint(target, source) {
  target.width = source ? source.w : 1; target.height = source ? source.h : 1;
  if (source) target.getContext('2d').drawImage(source.canvas, 0, 0);
}

// ---- which block, and what it is ----------------------------------------------------------------
const model = block => (catalog.models[block.model]) || {name: block.model, category: '', key: '', tint: [152, 152, 152], pictures: [], scene: null, params: []};
const isNam = block => catalog.nam.includes(block.model);
const namKinds = () => (catalog.nam_kinds && catalog.nam_kinds.length ? catalog.nam_kinds : [{name: 'NAM', gears: []}]);
function namKind(taken) {                                    // 'NAM Amp + cab', ... for a capture; the last kind takes the rest
  const kinds = namKinds();
  return (kinds.find(kind => kind.gears.includes((taken && taken.gear) || '')) || kinds[kinds.length - 1]).name;
}
const kindOf = block => { const taken = capture(block); return taken && taken.name && 'gear' in taken ? namKind(taken) : model(block).category; };
function capture(block) {
  if (!isNam(block) || !Number.isInteger(block.slot)) return null;
  return (state.captures || []).find(c => c.slot === block.slot) || {slot: block.slot, name: 'IR slot ' + block.slot, icon: ''};
}
function ownPictures(block) {
  const taken = capture(block);
  if (taken && taken.icon) return catalog.captures.pictures.map(url => url.replace('{icon}', encodeURIComponent(taken.icon))).concat(model(block).pictures);
  return model(block).pictures;
}

// ---- the look: a block's own choice in this preset, then the preset's, then the default for its kind -----------
let look = null;                                             // {assign, factory, categories, presets}, as settings.json keeps it
const presetKey = () => state && state.preset && Number.isInteger(state.preset.setlist) && Number.isInteger(state.preset.number)
  ? state.preset.setlist + ':' + state.preset.number : null;
const keptLook = () => (look && presetKey() && look.presets[presetKey()]) || null;
// A look kept under another name was another preset's (this number was written over, or the presets were moved).
const presetLook = () => { const kept = keptLook(); return kept && kept.name === (state.preset.name || '') ? kept : null; };
const blockKey = block => isNam(block) && Number.isInteger(block.slot) ? 'slot:' + block.slot : block.model;
const ownLook = block => { const mine = presetLook(); return (mine && mine.blocks[blockKey(block)]) || {}; };
const usable = name => name && catalog.scenes[name] ? name : null;
function defaultScene(block) {
  const m = model(block);
  return look ? usable(look.assign.category[m.key]) || usable(look.assign.default) || m.scene : m.scene;
}
function sceneOf(block) {                                    // {name, from: 'own' | 'preset' | 'default'}
  const mine = presetLook(), whole = mine && usable(mine.scene), under = whole || defaultScene(block);
  const own = usable(ownLook(block).scene);
  // (a background of its own that is the one it would have anyway says nothing: it counts as that one, as focus_view.tidy_looks keeps it)
  if (own && own !== under) return {name: own, from: 'own'};
  return whole ? {name: whole, from: 'preset'} : {name: under, from: 'default'};
}
const givenPicture = block => { const id = ownLook(block).picture; return (id && catalog.pictures && catalog.pictures[id]) ? id : null; };
function ownPictureId(block) {
  const taken = capture(block);
  return taken && taken.icon ? 'capture:' + taken.icon : model(block).picture || null;
}
function pictures(block) {                                   // best first; a picture given to the block comes before its own
  const given = givenPicture(block);
  return given ? catalog.pictures[given].urls : ownPictures(block);
}
function ordered() {
  // Each DSP in signal order: its input, the blocks by place (the lower path marked), its output.
  // The split and the join show only on a DSP that uses its lower path.
  const groups = [];
  for (const dsp of [0, 1]) {
    const here = state.blocks.filter(b => b.dsp === dsp);
    const blocks = here.filter(b => /^block/.test(b.id));
    const selected = state.selected && state.selected.dsp === dsp ? state.selected.id : '';
    if (!blocks.length && !selected && dsp === 1) continue;
    const parallel = blocks.some(b => b.path === 1);
    const middle = blocks.concat(parallel ? here.filter(b => b.id === 'split' || b.id === 'join') : [])
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.id === 'split' ? -1 : b.id === 'split' ? 1 : 0) || a.path - b.path);
    const pick = id => here.filter(b => b.id === id && (id === 'inputA' || id === 'outputA' || id === selected));
    groups.push([...pick('inputA'), ...pick('inputB'), ...middle, ...(parallel ? [] : here.filter(b => (b.id === 'split' || b.id === 'join') && b.id === selected)),
                 ...pick('outputA'), ...pick('outputB')]);
  }
  return groups;
}
function current() {
  if (!state || !state.blocks.length) return null;
  if (state.selected) return state.blocks.find(b => b.dsp === state.selected.dsp && b.id === state.selected.id) || null;
  return null;
}

// ---- the chain strip ----------------------------------------------------------------------------
let shownChain = '';
function drawChain() {
  const now = current(), groups = ordered();
  // Only when the chain itself has changed (not with every value): its pictures are not loaded again for a knob turn.
  const key = JSON.stringify([groups.map(group => group.map(b => [b.dsp, b.id, b.model, b.enabled, b.path, b.slot ?? 0, (capture(b) || {}).icon || '', givenPicture(b) || ''])),
                              now ? [now.dsp, now.id] : null]);
  if (key === shownChain) return;
  shownChain = key;
  const chain = $('chain'); chain.textContent = '';
  groups.forEach((group, index) => {
    if (index) { const mark = document.createElement('span'); mark.className = 'mark'; mark.textContent = 'DSP 2'; chain.append(mark); }
    const run = document.createElement('div'); run.className = 'run';
    for (const b of group) {
      // (the split and the join have no cell of their own in HX Edit's chain to click)
      const m = model(b), taken = capture(b), item = document.createElement(b.id === 'split' || b.id === 'join' ? 'div' : 'button');
      if (item.tagName === 'BUTTON') item.onclick = () => ask('select', {dsp: b.dsp, id: b.id});
      item.className = 'blk' + (b === now ? ' sel' : '') + (b.enabled ? '' : ' off') + (b.path === 1 && /^block/.test(b.id) ? ' low' : '');
      item.style.setProperty('--c', m.tint.join(' '));
      item.title = m.name + (taken ? ', ' + taken.name : '') + (b.enabled ? '' : ' (bypassed)');
      item.innerHTML = '<span class="pic"><img alt=""></span><span class="nm"></span>';
      const img = item.querySelector('img'), urls = pictures(b).slice().reverse();   // the small picture is plenty here
      img.onerror = () => { if (urls.length) img.src = urls.shift(); else img.style.visibility = 'hidden'; };
      if (urls.length) img.src = urls.shift(); else img.style.visibility = 'hidden';
      item.querySelector('.nm').textContent = taken ? taken.name : m.name;
      run.append(item);
    }
    chain.append(run);
  });
}

// ---- the scene ----------------------------------------------------------------------------------
function focusGearBox(G, shape, widest) {
  // {w, h} of the gear's box for a picture `shape` wide per high, where G is the height of tall gear.
  if (!(shape > 1)) return {w: G, h: G};
  let h = G / Math.pow(shape, .4), w = h * shape;
  if (w > widest) { w = widest; h = w / shape; }
  return {w, h};
}
function place() {
  // With the Look panel open, the gear stands in the middle of what the panel leaves in view (the scene still fills it all).
  const full = scene.clientWidth, H = scene.clientHeight, W = full - (app.classList.contains('looking') ? $('look').offsetWidth : 0);
  const G = Math.max(180, Math.min(H * .72, W * .46, 680)), base = Math.round(H * .84);
  // The gear's box follows its picture's shape. Tall or square gear (a pedal, a combo, a cab) stands G high. Wide gear
  // (an amp head, a rack unit) would be left small by that square, so it stands nearly as high and is let grow wider,
  // up to what the scene has beside it (an amp head: about six sevenths of G high, where the square left it two thirds).
  const gear = $('gearPicture'), shape = gear.width > 1 ? gear.width / gear.height : 1;
  const box = focusGearBox(G, shape, Math.min(W * .56, G * 1.6));
  Object.assign($('gear').style, {width: box.w + 'px', height: box.h + 'px', left: (W - box.w) / 2 + 'px', top: base - box.h + 'px'});
  if (gear.width > 1) $('shadow').style.width = Math.min(box.w, box.h * shape) * 1.12 + 'px';
  for (const plate of plates) {
    const frame = plate.frame; if (!frame) continue;
    // The Floor pack's own rule (focus_bg.fit_plate): the scene's focus point lands under the gear's base.
    const s = Math.max(full / frame.w, H / frame.h) * frame.zoom * 1.03, w = frame.w * s, h = frame.h * s;
    const x = Math.min(Math.max(frame.focus[0] * w - W / 2, 12), Math.max(12, w - full - 12));
    const y = Math.min(Math.max(frame.focus[1] * h - (base - G * .09), 8), Math.max(8, h - H - 8));
    Object.assign(plate.firstElementChild.style, {width: w + 'px', height: h + 'px', left: -x + 'px', top: -y + 'px'});
    plate.style.setProperty('--gain', frame.gain);
  }
}
function showScene(name) {
  const now = plates[plateOn];
  if (now.sceneName === name) return;
  const next = plates[plateOn ^= 1], sc = name && catalog.scenes[name];
  next.sceneName = name;
  const img = next.firstElementChild;
  if (!sc) { next.frame = null; img.removeAttribute('src'); next.classList.remove('on'); now.classList.remove('on'); return; }
  next.frame = sc;
  img.onerror = () => {                                        // no large picture on this PC: the Floor's own background
    if (!sc.small || img.getAttribute('src') === sc.small.picture) return;
    next.frame = sc.small; img.src = sc.small.picture; place();
  };
  img.src = sc.pictures[0];
  place(); next.classList.add('on'); now.classList.remove('on');
}
async function showGear(block) {
  const urls = pictures(block), key = urls.join('|');
  if (key === shownPicture) return;
  shownPicture = key;
  const found = await firstPicture(urls) || (givenPicture(block) ? await firstPicture(ownPictures(block)) : null);
  if (key !== shownPicture) return;                             // another block was picked meanwhile
  const gear = $('gearPicture');
  paint(gear, found); paint($('lcdGear'), found);
  gear.style.opacity = found ? 1 : 0;
  gear.classList.remove('in'); void gear.offsetWidth; gear.classList.add('in');
  place();
}

// ---- the deck -----------------------------------------------------------------------------------
const ARC = 'M18.2 81.8 A45 45 0 1 1 81.8 81.8';
function controlsOf(block) {
  // On a NAM block the capture is the line under the title, not a control.
  return model(block).params.filter(p => !(isNam(block) && p.id === 'Index'));
}
function wire(el, p, block) {
  // The page's own controls change the block as HX Edit's sliders do (pane_controls.js).
  wireControl(el, p, block, () => { fill(el, p); drawFloor(block); });
}
function control(p) {
  const el = document.createElement('div'); el.className = 'ctl'; el.dataset.id = p.id;
  if (p.kind === 'switch') el.innerHTML = '<button class="lever" role="switch"><span class="led"></span><span class="nut"></span><span class="bat"></span></button><div class="val"></div><div class="nm"></div>';
  else el.innerHTML = '<div class="dial" role="slider" tabindex="0"><svg class="ring" viewBox="0 0 100 100"></svg><span class="skirt"></span><span class="cap"></span><span class="hand"></span></div><div class="val"></div><div class="nm"></div>';
  if (p.sync) el.insertAdjacentHTML('beforeend', '<button class="sync" title="Follow the tempo">Sync</button>');
  el.querySelector('.nm').textContent = p.name;
  (el.querySelector('.dial') || el.querySelector('.lever')).setAttribute('aria-label', p.name);
  return el;
}
function fill(el, p) {
  const value = valueOf(p.id);
  el.querySelector('.val').textContent = text(p);
  if (p.kind === 'switch') {
    const up = value === true || (typeof value === 'number' && value === p.max);
    el.querySelector('.lever').classList.toggle('down', !up);
    el.querySelector('.lever').setAttribute('aria-checked', up);
    return;
  }
  const names = synced(p) ? notes() : p.kind === 'steps' ? positions(p) : null;
  const n = names ? names.length : 0;
  const t = position(p);
  el.querySelector('.dial').style.setProperty('--a', (-135 + 270 * t) + 'deg');
  el.querySelector('.dial').setAttribute('aria-valuetext', text(p));
  const ring = el.querySelector('.ring'), key = n && n <= 12 ? 'dots' + n + ':' + Math.round(t * (n - 1)) : 'arc' + t.toFixed(4);
  if (ring.dataset.key !== key) {
    ring.dataset.key = key;
    ring.innerHTML = n && n <= 12
      ? Array.from({length: n}, (_, i) => {
          const a = (135 + 270 * i / (n - 1)) * Math.PI / 180;
          return `<circle class="dot${Math.round(t * (n - 1)) === i ? ' on' : ''}" cx="${50 + 45 * Math.cos(a)}" cy="${50 + 45 * Math.sin(a)}" r="2.7"/>`;
        }).join('')
      : `<path class="track" d="${ARC}"/><path class="fill" d="${ARC}" pathLength="100" stroke-dasharray="${Math.max(.01, t * 100)} 100"/>`;
  }
  const sync = el.querySelector('.sync'); if (sync) sync.classList.toggle('on', synced(p));
}
function drawDeck(block) {
  const list = controlsOf(block), box = $('controls'), key = block.dsp + '|' + block.id + '|' + block.model;
  if (key !== shownKey) {                                      // another block: its own set of controls
    shownKey = key; held.clear();
    box.className = 'controls' + (list.length > 11 ? ' s' : list.length > 8 ? ' m' : '');
    box.replaceChildren(...list.map(p => { const el = control(p); wire(el, p, block); return el; }));
  }
  list.forEach((p, i) => fill(box.children[i], p));
  // Bypass: only what HX Edit can bypass (not an input or an output).
  $('bypass').hidden = model(block).bypass !== true;
  $('stomp').setAttribute('aria-pressed', block.enabled);
  $('stomp').onclick = () => ask('set', {dsp: block.dsp, id: block.id, key: '@enabled', value: !block.enabled, phase: 'single'});
  $('stompText').textContent = block.enabled ? 'On' : 'Bypassed';
}

// ---- what the Floor's Focus View draws: the same scene and picture, and its own first page of six ----
function drawFloor(block) {
  const m = model(block), sc = catalog.scenes[sceneOf(block).name];
  const small = sc ? (sc.small ? sc.small.picture : sc.pictures[sc.pictures.length - 1]) : '';
  if ($('lcdBg').getAttribute('src') !== small) { if (small) $('lcdBg').src = small; else $('lcdBg').removeAttribute('src'); }
  $('lcdCat').textContent = m.category; $('lcdModel').textContent = m.name;
  const page = m.params.map(p => ({name: p.name, text: isNam(block) && p.id === 'Index' ? (capture(block) || {}).name || '' : text(p)}));
  const cols = $('lcdCols');
  while (cols.children.length < Math.min(6, page.length)) cols.insertAdjacentHTML('beforeend', '<div><u></u><s></s></div>');
  while (cols.children.length > Math.min(6, page.length)) cols.lastChild.remove();
  page.slice(0, 6).forEach((item, i) => { cols.children[i].children[0].textContent = item.text; cols.children[i].children[1].textContent = item.name; });
  $('floorPage').textContent = page.length > 6 ? 'Page 1 of ' + Math.ceil(page.length / 6) : '';
}

// ---- the list you open on purpose: another model, or another capture ------------------------------------
let picking = null, pickedKind = '';                         // 'model' | 'capture'; the category shown
function openPicker(kind) {
  const block = current(); if (!block) return;
  picking = kind;
  pickedKind = kind === 'capture' || isNam(block) ? 'NAM' : model(block).category;
  $('pickerSearch').value = '';
  $('pickerSearch').hidden = kind === 'capture';
  $('pickerKinds').hidden = kind === 'capture';
  fillPicker();
  const picker = $('picker'); picker.classList.add('open'); picker.inert = false; scene.classList.add('picking');
  if (kind !== 'capture') setTimeout(() => $('pickerSearch').focus(), 60);
}
function closePicker() {
  if (!picking) return;
  picking = null;
  const picker = $('picker'); picker.classList.remove('open'); picker.inert = true; scene.classList.remove('picking');
}
function row(name, urls, note, isCurrent, choose) {
  const el = document.createElement('button');
  el.className = 'row' + (isCurrent ? ' cur' : '');
  el.innerHTML = '<img alt="" loading="lazy"><span></span><small></small>';
  const img = el.firstChild, list = (urls || []).slice().reverse();   // the small picture is plenty in a list
  img.onerror = () => { if (list.length) img.src = list.shift(); else img.style.visibility = 'hidden'; };
  if (list.length) img.src = list.shift(); else img.style.visibility = 'hidden';
  el.children[1].textContent = name; el.children[2].textContent = note || '';
  el.onclick = choose;
  return el;
}
function fillPicker() {
  const block = current(), rows = $('pickerRows'), kinds = $('pickerKinds');
  if (!block || !picking) return;
  const lists = catalog.lists || [], captures = state.captures || [];
  const query = picking === 'capture' ? '' : $('pickerSearch').value.trim().toLowerCase();
  $('pickerTitle').textContent = picking === 'capture' ? 'Captures on the Floor' : 'Change the model';
  kinds.textContent = '';
  if (picking === 'model') {
    for (const group of [...lists, {name: 'NAM', tint: [176, 112, 224]}]) {
      const chip = document.createElement('button');
      chip.textContent = group.name; chip.className = !query && group.name === pickedKind ? 'on' : '';
      chip.style.setProperty('--k', group.tint.join(' '));
      chip.onclick = () => { pickedKind = group.name; $('pickerSearch').value = ''; fillPicker(); rows.scrollTop = 0; };
      kinds.append(chip);
    }
  }
  rows.textContent = '';
  const taken = capture(block);
  const captureRow = c => row(c.name, catalog.captures.pictures.map(url => url.replace('{icon}', encodeURIComponent(c.icon || ''))), query ? namKind(c) : 'slot ' + c.slot,
        !!taken && taken.slot === c.slot, () => { ask('capture', {dsp: block.dsp, id: block.id, slot: c.slot}); closePicker(); });
  const captureRows = () => captures.filter(c => !query || c.name.toLowerCase().includes(query)).map(captureRow);
  // The captures on the Floor under their kinds, as the block picker's NAM categories have them (a kind with none is left out).
  const capturesByKind = () => namKinds().flatMap(kind => {
    const mine = captures.filter(c => namKind(c) === kind.name);
    if (!mine.length) return [];
    const h = document.createElement('h3'); h.textContent = kind.name;
    return [h, ...mine.map(captureRow)];
  });
  // (HX Edit's Stereo folder gives a model that plays in mono or in stereo its stereo version, its Mono folder the mono
  // one: the choice says which, as the Workbench's picker does)
  const modelRow = (symbol, note, folder) => { const m = catalog.models[symbol];
    const version = m.stereo && folder === 'Stereo' ? true : m.stereo && folder === 'Mono' ? false : null;
    const choice = version === null ? {symbol} : {symbol, stereo: version};
    const current = symbol === block.model && (version === null || version === (block.stereo === true));
    return row(m.name, m.pictures, note, current, () => { ask('model', {dsp: block.dsp, id: block.id, ...choice}); closePicker(); }); };
  if (query) {                                                // a search looks through every model and capture
    const found = [];
    for (const group of lists) for (const folder of group.folders) for (const symbol of folder.models) {
      if (catalog.models[symbol].name.toLowerCase().includes(query)) found.push(modelRow(symbol, group.name + (folder.name ? ', ' + folder.name : ''), folder.name));
    }
    found.push(...captureRows());
    rows.append(...found.slice(0, 80));
    if (!found.length) rows.innerHTML = '<p>Nothing matches that search.</p>';
  } else if (picking === 'capture' || pickedKind === 'NAM') {
    const list = capturesByKind();
    rows.append(...list);
    if (!list.length) rows.innerHTML = '<p>No capture on the Floor yet. Put one there from the NAM tab.</p>';
  } else {
    const group = lists.find(g => g.name === pickedKind) || lists[0];
    for (const folder of group ? group.folders : []) {
      if (group.folders.length > 1) { const h = document.createElement('h3'); h.textContent = folder.name; rows.append(h); }
      rows.append(...folder.models.map(symbol => modelRow(symbol, '', folder.name)));
    }
  }
}

// ---- Change look: this block (in this preset), this preset, the defaults ---------------------------------------
// Nothing is changed here: each choice is asked of the launcher, which keeps it and sends the looks back.
let lookOpen = false, lookTab = 'block', lookPart = 'scene', lookFind = '', lookKind = null, shownLook = '', shownLookAt = '';
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
const sceneThumb = name => { const sc = catalog.scenes[name]; return sc ? (sc.small ? sc.small.picture : sc.pictures[sc.pictures.length - 1]) : ''; };
const presetRef = () => ({setlist: state.preset.setlist, number: state.preset.number});
const presetTitle = () => String(state.preset.number).padStart(3, '0') + ' ' + (state.preset.name || '');
function thumb(urls, cls) {                                  // the smallest picture that loads
  const img = el('img', cls), list = (urls || []).slice().reverse();
  img.alt = ''; img.loading = 'lazy';
  img.onerror = () => { if (list.length) img.src = list.shift(); else img.style.visibility = 'hidden'; };
  if (list.length) img.src = list.shift(); else img.style.visibility = 'hidden';
  return img;
}
function sceneGrid(now, pick, {marked = null, mark = 'Default', none = null} = {}) {
  const grid = el('div', 'scenes');
  if (none) { const off = el('button', now ? '' : 'cur'); off.append(el('div', 'none', none)); off.onclick = () => pick(null); grid.append(off); }
  for (const [name, sc] of Object.entries(catalog.scenes)) {
    const cell = el('button', name === now ? 'cur' : ''), img = el('img');
    img.alt = ''; img.loading = 'lazy'; img.src = sceneThumb(name);
    cell.append(img, el('span', '', sc.name));
    if (name === marked) { cell.classList.add('start'); cell.append(el('i', '', mark)); cell.title = 'Where these blocks start. Click to put it back.'; }
    cell.onclick = () => pick(name);
    grid.append(cell);
  }
  return grid;
}
function heading(text, note, undo) {
  const h = el('h3', '', text);
  if (note) h.append(el('small', '', note));
  if (undo) { const back = el('button', '', undo[0]); back.onclick = undo[1]; h.append(back); }
  return h;
}
function lookBlockTab(pane, block) {
  if (!block || !presetKey()) { pane.append(el('p', 'lead', block ? 'HX Edit has not said which preset this is yet.' : 'Select a block above to change its look.')); return; }
  const m = model(block), taken = capture(block), own = ownLook(block), key = blockKey(block), from = sceneOf(block);
  const change = more => ask('look', {scope: 'block', preset: presetRef(), key, ...more});
  const who = el('p', 'who', taken ? taken.name : m.name); who.append(el('span', '', 'in ' + presetTitle())); pane.append(who);
  pane.append(el('p', 'lead', 'Only this block, only in this preset. Everything else keeps its look.'));
  const mine = presetLook(), under = (mine && usable(mine.scene)) || defaultScene(block);
  const given = givenPicture(block), shownId = given || ownPictureId(block);
  // The two things to choose, with what each is now; the one picked shows its choices below.
  const parts = el('div', 'parts');
  const part = (name, title, picture, now, changed) => {
    const card = el('button', changed ? 'changed' : ''), text = el('span');
    card.setAttribute('aria-selected', lookPart === name);
    text.append(el('b', '', title), el('small', '', now));
    card.append(picture, text);
    card.onclick = () => { lookPart = name; drawLook(true); };
    parts.append(card);
  };
  const backdrop = el('img', 'bg'); backdrop.alt = ''; backdrop.src = sceneThumb(from.name);
  part('scene', 'Background', backdrop, catalog.scenes[from.name] ? catalog.scenes[from.name].name : '', from.from === 'own');
  part('picture', 'Picture', thumb(pictures(block)), given ? catalog.pictures[given].name : taken ? taken.name : m.name, !!given);
  pane.append(parts);
  if (lookPart === 'scene') {
    pane.append(heading('Background', from.from === 'own' ? 'chosen for this block' : from.from === 'preset' ? 'from this preset' : 'the ' + (m.category || 'block') + ' default',
                        from.from === 'own' ? [mine && mine.scene ? "Use the preset's" : 'Use the default', () => change({scene: null})] : null));
    pane.append(sceneGrid(from.name, name => change({scene: name}), {marked: under, mark: mine && usable(mine.scene) ? 'Preset' : 'Default'}));
    return;
  }
  pane.append(heading('Picture', given ? 'chosen for this block' : taken ? "the capture's own picture" : "the model's own picture",
                      given ? ['Use its own', () => change({picture: null})] : null));
  const search = el('input'); search.type = 'search'; search.placeholder = 'Search the pictures'; search.value = lookFind; search.spellcheck = false;
  const pics = el('div', 'pics'), group = isNam(block) ? 'NAM' : m.category;
  const fill = () => {
    const query = search.value.trim().toLowerCase();
    lookFind = search.value;
    const all = Object.entries(catalog.pictures || {}).filter(([, p]) => !query || p.name.toLowerCase().includes(query));
    const list = (query ? all : all.filter(([id, p]) => p.group === group || id === shownId)).slice(0, 80);   // its own kind first; a search looks through all
    pics.replaceChildren(...list.map(([id, p]) => {
      const cell = el('button', id === shownId ? 'cur' : ''); cell.title = p.name;
      cell.append(thumb(p.urls));
      cell.onclick = () => change({picture: id === ownPictureId(block) ? null : id});
      return cell;
    }));
    if (!list.length) pics.append(el('p', 'lead', 'Nothing matches that search.'));
  };
  search.oninput = fill; fill();
  pane.append(search, pics);
}
function lookPresetTab(pane, block) {
  if (!presetKey()) { pane.append(el('p', 'lead', 'HX Edit has not said which preset this is yet.')); return; }
  const mine = presetLook(), kept = keptLook();
  pane.append(el('p', 'who', presetTitle()));
  if (kept && !mine) {                                       // a look is kept at this number under another name
    const note = el('p', 'lead', 'A look was saved at this number for "' + kept.name + '". '), take = el('button', '', 'Use it for this preset');
    take.onclick = () => ask('look', {scope: 'preset', preset: presetRef(), adopt: true});
    note.append(take); pane.append(note);
  }
  pane.append(el('p', 'lead', 'This preset only. A block with a look of its own keeps it.'));
  // One background for the whole preset: a row that opens its choices, so the blocks below stay in view.
  const whole = mine && usable(mine.scene), cats = el('div', 'cats'), row = el('button', whole ? 'changed' : ''), mark = el('img');
  row.setAttribute('aria-expanded', lookKind === 'preset');
  mark.alt = ''; if (whole) mark.src = sceneThumb(whole); else mark.style.visibility = 'hidden';
  row.append(el('span', '', 'Whole preset'), mark, el('span', '', whole ? catalog.scenes[whole].name : 'By kind of block'));
  row.onclick = () => { lookKind = lookKind === 'preset' ? null : 'preset'; drawLook(true); };
  cats.append(row);
  if (lookKind === 'preset') cats.append(sceneGrid(whole, name => ask('look', {scope: 'preset', preset: presetRef(), scene: name}), {none: 'By kind of block'}));
  pane.append(heading('Background'), cats);
  pane.append(heading('Blocks in this preset'));
  const rows = el('div', 'blocks');
  for (const item of ordered().flat().filter(b => b.id !== 'split' && b.id !== 'join')) {
    const m = model(item), taken = capture(item), from = sceneOf(item);
    // (the dot after the name is the background's, as the tag is; a picture of its own shows as the picture itself)
    const row = el('button', (item === block ? 'cur' : '') + (from.from !== 'default' ? ' changed' : '')), text = el('span');
    row.title = "Change this block's look";
    const title = el('b'); title.append(el('span', '', taken ? taken.name : m.name));
    const under = el('small', '', kindOf(item) || 'Block');
    text.append(title, under);
    const bg = el('img', 'bg'); bg.alt = ''; bg.loading = 'lazy'; bg.src = sceneThumb(from.name);
    // The tag beside the background speaks for the background alone.
    const tag = el('span', 'tag ' + from.from, from.from === 'own' ? 'Its own' : from.from === 'preset' ? 'Preset' : 'Default');
    tag.title = 'Its background: ' + (from.from === 'own' ? 'chosen for this block' : from.from === 'preset' ? "this preset's" : 'the default for its kind');
    row.append(thumb(pictures(item), 'g'), text, bg, tag);
    row.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 8 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 1.5 6 6l-4.5 4.5"/></svg>');
    row.onclick = () => { lookTab = 'block'; lookPart = 'scene'; ask('select', {dsp: item.dsp, id: item.id}); drawLook(true); };
    rows.append(row);
  }
  pane.append(rows);
  if (mine) { const clear = el('button', 'linkish', 'Put this preset back on the defaults'); clear.onclick = () => ask('look', {scope: 'preset', preset: presetRef(), clear: true}); pane.append(clear); }
}
function lookDefaultsTab(pane) {
  pane.append(el('p', 'lead', 'What every preset starts from: one background for each kind of block. The Floor look page edits the same choices.'));
  const cats = el('div', 'cats');
  let moved = 0;                                             // how many kinds are not on their starting background
  for (const [key, label] of [...look.categories, ['default', 'Everything else']]) {
    const now = key === 'default' ? usable(look.assign.default) : usable(look.assign.category[key]) || usable(look.assign.default);
    const starting = key === 'default' ? look.factory.default : look.factory.category[key];
    const changed = !!usable(starting) && now !== starting;
    if (changed) moved++;
    const row = el('button', changed ? 'changed' : ''); row.setAttribute('aria-expanded', lookKind === key);
    row.title = changed ? 'Changed from ' + catalog.scenes[starting].name + '. Click to choose.' : '';
    const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = sceneThumb(now);
    row.append(el('span', '', label), img, el('span', '', now ? catalog.scenes[now].name : ''));
    row.onclick = () => { lookKind = lookKind === key ? null : key; drawLook(true); };
    cats.append(row);
    if (lookKind === key) cats.append(sceneGrid(now, name => ask('look', {scope: 'default', category: key, scene: name}), {marked: starting}));
  }
  pane.append(cats);
  pane.append(heading('Capture pictures'));
  pane.append(el('p', 'lead', "A NAM capture's picture is chosen on its row in the NAM library. It is the same in every preset unless a preset gives that capture another."));
  if (moved) {                                               // (a dot marks each one; its outlined background puts just that one back)
    const back = el('button', 'linkish', 'Put every default back'); back.onclick = () => ask('look', {scope: 'default', reset: true});
    pane.append(back);
  }
}
function drawLook(force) {
  if (!lookOpen || !catalog || !state || !look) return;
  const block = current();
  // Only when something it shows has changed (not with every knob turn): its pictures and its scroll stay put.
  const key = JSON.stringify([lookTab, lookPart, lookKind, presetKey(), state.preset && state.preset.name, block && [block.dsp, block.id, block.model, block.slot ?? 0],
                              lookTab === 'defaults' ? look.assign : keptLook(), lookTab === 'preset' ? shownChain : '', (state.captures || []).length]);
  if (!force && key === shownLook) return;
  // The same tab on the same block of the same preset keeps its scroll; anything else starts at the top.
  const pane = $('lookPane'), at = JSON.stringify([lookTab, presetKey(), block && [block.dsp, block.id]]), keep = at === shownLookAt ? pane.scrollTop : 0;
  const typing = document.activeElement && document.activeElement.type === 'search' && pane.contains(document.activeElement);
  shownLook = key; shownLookAt = at;
  document.querySelectorAll('.scope button').forEach(tab => tab.setAttribute('aria-selected', tab.dataset.tab === lookTab));
  pane.textContent = '';
  $('look').classList.toggle('packs', lookTab === 'packs');
  if (lookTab === 'block') lookBlockTab(pane, block); else if (lookTab === 'preset') lookPresetTab(pane, block);
  else if (lookTab === 'packs') pane.append(packsBox.el); else lookDefaultsTab(pane);
  $('lookNote').textContent = presetKey() && presetLook()
    ? "This preset's look shows here, and on the Floor once HX Edit closes."
    : 'Save writes the defaults to the file the Floor reads at its next picture update.';
  pane.scrollTop = keep;
  if (typing) { const search = pane.querySelector('input[type=search]'); if (search) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); } }
}
function openLook() {
  if (!look) return;
  closePicker();
  lookOpen = true; lookTab = current() ? 'block' : 'preset'; lookPart = 'scene'; lookFind = ''; lookKind = null;   // first: the block you are looking at
  const panel = $('look'); panel.classList.add('open'); panel.inert = false;
  app.classList.add('looking'); $('lookButton').setAttribute('aria-expanded', 'true'); $('lookButton').setAttribute('aria-pressed', 'true');
  drawLook(true); place();
  packsBox.refresh();                                          // (what the Floor has now: Art packs and its one line)
}
function closeLook() {
  if (!lookOpen) return;
  lookOpen = false;
  const panel = $('look'); panel.classList.remove('open'); panel.inert = true;
  app.classList.remove('looking'); $('lookButton').setAttribute('aria-expanded', 'false'); $('lookButton').setAttribute('aria-pressed', 'false');
  place();
}

// ---- the top bar: preset, snapshot, undo, DSP ----------------------------------------------------------------
let dsp = null;
function drawBar() {
  const preset = state.preset, names = state.snapshots || [], on = state.snapshot;
  $('preset').hidden = !preset;
  if (preset) { $('presetNum').textContent = String(preset.number).padStart(3, '0'); $('presetName').textContent = preset.name || ''; }
  // The list is offered when HX Edit's own preset list could be read for this setlist; the arrows always.
  const listed = !!preset && Array.isArray(state.presets) && state.presets.length > 0;
  $('presetButton').disabled = !listed;
  $('presetButton').title = listed && $('presetList').hidden ? 'Choose a preset' : '';   // no tooltip over its open list
  if (!listed) closePresets(); else if (!$('presetList').hidden) fillPresets();
  const has = Number.isInteger(on) && on >= 0 && on < names.length;
  $('snapButton').hidden = !has;
  if (has) { $('snapNum').textContent = on + 1; $('snapName').textContent = names[on] || 'Snapshot ' + (on + 1); }
  else closeSnapshots();
  $('undo').disabled = state.undo === false;
  if (!$('snapList').hidden) fillSnapshots();
}
function fillSnapshots() {
  const list = $('snapList'), names = state.snapshots || [];
  list.style.left = $('snapButton').offsetLeft + 'px';
  list.replaceChildren(...names.map((name, index) => {
    const row = document.createElement('button');
    row.className = index === state.snapshot ? 'cur' : '';
    row.innerHTML = '<span></span><span></span>';
    row.firstChild.textContent = index + 1; row.lastChild.textContent = name || 'Snapshot ' + (index + 1);
    row.onclick = () => { ask('snapshot', index); closeSnapshots(); };
    return row;
  }));
}
function closeSnapshots() { $('snapList').hidden = true; $('snapButton').setAttribute('aria-expanded', 'false'); $('snapButton').title = 'Choose a snapshot'; }
let shownPresets = '';
function fillPresets() {
  // The loaded setlist's presets by number; redrawn only when a name or the loaded preset changes (it keeps its scroll).
  const list = $('presetList'), names = state.presets || [], at = state.preset ? state.preset.number : -1;
  const key = at + '\n' + names.join('\n');
  list.style.left = $('preset').offsetLeft + 'px';
  if (key === shownPresets && list.childElementCount === names.length) return;
  shownPresets = key;
  list.replaceChildren(...names.map((name, index) => {
    const row = document.createElement('button');
    row.className = index === at ? 'cur' : '';
    row.innerHTML = '<span></span><span></span>';
    row.firstChild.textContent = String(index).padStart(3, '0'); row.lastChild.textContent = name;
    row.onclick = () => { if (index !== at) ask('preset', index); closePresets(); };
    return row;
  }));
}
function openPresets() {
  closeSnapshots(); shownPresets = '';
  fillPresets();
  $('presetList').hidden = false; $('presetButton').setAttribute('aria-expanded', 'true'); $('presetButton').title = '';
  const current = $('presetList').querySelector('.cur');
  if (current) current.scrollIntoView({block: 'center'});
}
function closePresets() {
  $('presetList').hidden = true; $('presetButton').setAttribute('aria-expanded', 'false');
  $('presetButton').title = $('presetButton').disabled ? '' : 'Choose a preset';
}
let toastTimer = 0;
function toast(text) {
  // Something asked for here did not happen (a preset that did not load, a model with no room on its DSP).
  const line = $('toast');
  line.textContent = String(text || ''); line.hidden = !line.textContent;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { line.hidden = true; }, 6000);
}
function drawDsp() {
  // Each DSP's blocks out of what they may use on the Floor (its own meter's figure), coloured as HX Edit Unbound's meter.
  $('dsp').replaceChildren(...(dsp || []).map((view, index) => {
    const el = document.createElement('div');
    if (!view || typeof view.used !== 'number') { el.hidden = true; return el; }
    el.className = view.level || '';
    el.innerHTML = '<span></span><i><b></b></i><span></span>';
    el.firstChild.textContent = 'DSP ' + (index + 1);
    el.querySelector('b').style.width = Math.min(100, 100 * view.used / view.budget) + '%';
    el.lastChild.textContent = view.used + '/' + view.budget;
    return el;
  }));
}

// ---- everything together ------------------------------------------------------------------------
function render() {
  if (!catalog || !state) return;
  const block = current();
  app.classList.toggle('empty', !block);
  $('hint').hidden = !!block;
  drawBar();
  drawChain();
  $('lookButton').hidden = !look;
  if (!block) {
    closePicker();
    $('hintText').textContent = !state.blocks.length ? 'Waiting for a preset from HX Edit.'
      : state.blocks.some(block => /^block/.test(block.id)) ? 'Select a block above, or on the Floor.'
      : 'This preset has no blocks yet. Pick its input or output above, or add a block in the editor.';
    app.classList.remove('off'); app.style.setProperty('--tint', '152 152 152');
    showScene(null); shownKey = ''; shownPicture = '';
    drawLook();
    return;
  }
  const m = model(block), taken = capture(block);
  app.style.setProperty('--tint', m.tint.join(' '));
  app.classList.toggle('off', !block.enabled);
  $('cat').textContent = kindOf(block) || 'Block';              // a NAM block says which kind of capture it plays
  $('modelName').textContent = m.name;
  $('captureButton').hidden = !taken; $('captureName').textContent = taken ? taken.name : '';
  const title = $('cat').parentElement;                       // a NAM block: its capture's name is the big line
  title.classList.toggle('named', !!taken);
  title.style.setProperty('--fit', taken ? Math.max(.52, Math.min(1, 20 / taken.name.length)).toFixed(3) : 1);
  $('modelButton').disabled = !/^block/.test(block.id);          // an input or an output is not a model to change
  if (picking) fillPicker();
  showScene(sceneOf(block).name); showGear(block); drawDeck(block); drawFloor(block);
  drawLook();
}
function receive(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'catalog') { catalog = message.catalog; shownKey = ''; shownPicture = ''; shownChain = ''; }
  else if (message.type === 'state') state = message.state;
  else if (message.type === 'dsp') { dsp = message.dsp; drawDsp(); return; }
  else if (message.type === 'floor') { floorState(message.floor); return; }
  else if (message.type === 'look') look = message.look;      // (the scene, the gear and the strip each know when they differ)
  else if (message.type === 'notice') { toast(message.text); return; }
  else if (message.type === 'shown') { visible = message.shown === true; if (visible) place(); else { closePicker(); closeSnapshots(); closePresets(); closeLook(); $('toast').hidden = true; } return; }
  else return;
  render();
}
if (host) host.addEventListener('message', event => receive(event.data));
// A press-and-drag on the scene or a picture must not pick the picture up (the browser's own image drag shows a
// ghost of it). The page has no drag and drop of its own: knobs and sliders use pointer events.
addEventListener('dragstart', event => event.preventDefault());
window.focusReceive = receive;                                  // (tests feed the page through this)

$('back').onclick = () => ask('exit');
$('undo').onclick = () => ask('undo');
$('redo').onclick = () => ask('redo');
$('snapButton').onclick = () => {
  const list = $('snapList');
  if (list.hidden) { closePresets(); fillSnapshots(); list.hidden = false; $('snapButton').setAttribute('aria-expanded', 'true'); $('snapButton').title = ''; } else closeSnapshots();
};
$('presetPrev').onclick = () => { closePresets(); ask('preset', 'previous'); };
$('presetNext').onclick = () => { closePresets(); ask('preset', 'next'); };
$('presetButton').onclick = () => $('presetList').hidden ? openPresets() : closePresets();
addEventListener('pointerdown', e => {
  if (!$('snapList').hidden && !e.target.closest('#snapList, #snapButton')) closeSnapshots();
  if (!$('presetList').hidden && !e.target.closest('#presetList, #presetButton')) closePresets();
});
$('modelButton').onclick = () => picking === 'model' ? closePicker() : openPicker('model');
$('captureButton').onclick = () => picking === 'capture' ? closePicker() : openPicker('capture');
$('pickerClose').onclick = closePicker;
$('lookButton').onclick = () => lookOpen ? closeLook() : openLook();
$('lookClose').onclick = closeLook;
$('lookSave').onclick = () => ask('lookSave');
// Art packs (floor_packs/, the same as every Floor look's): the fourth tab, and its one line in the header (up to date,
// look changed: Apply now, behind). One state from the launcher, {type: "floor"}; clicks go back as "floor".
const floorAsk = (doing, more) => ask('floor', {do: doing, ...(more || {})});
const packsBox = ArtPacks(floorAsk);
const floorChip = FloorChip(floorAsk, {openPacks: () => { lookTab = 'packs'; lookKind = null; drawLook(true); }});
const packsDot = document.createElement('span'); packsDot.className = 'ap-tabdot'; packsDot.hidden = true;
document.querySelector('.scope [data-tab=packs]').append(packsDot);
$('lookChip').replaceWith(floorChip.el); floorChip.el.id = 'lookChip';
function floorState(floor) {
  packsBox.set(floor); floorChip.set(floor);
  packsDot.hidden = !tabDot(floor);
}
// (a row left open on a tab is closed when the tab is left: coming back, the tab reads from the top again)
document.querySelectorAll('.scope button').forEach(tab => { tab.onclick = () => { lookTab = tab.dataset.tab; lookKind = null; drawLook(true); }; });
$('pickerSearch').oninput = () => { fillPicker(); $('pickerRows').scrollTop = 0; };
scene.addEventListener('pointerdown', e => { if (picking && !e.target.closest('.picker')) closePicker(); });
$('floorToggle').onclick = e => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on); $('floor').classList.toggle('away', !on);
};
// The scene leans a little with the pointer, and never jumps: each frame it goes a small part of the way to where
// the pointer asks, and it drifts back to rest, more slowly, when the pointer leaves the scene or is over a panel.
const lean = {x: 0, y: 0, toX: 0, toY: 0, frame: 0};
function leanStep() {
  const rate = lean.toX === 0 && lean.toY === 0 ? .018 : .03;   // (slow on purpose: it should drift, not follow)
  lean.x += (lean.toX - lean.x) * rate; lean.y += (lean.toY - lean.y) * rate;
  const there = Math.abs(lean.toX - lean.x) < .002 && Math.abs(lean.toY - lean.y) < .002;
  if (there) { lean.x = lean.toX; lean.y = lean.toY; }
  scene.style.setProperty('--px', lean.x.toFixed(4)); scene.style.setProperty('--py', lean.y.toFixed(4));
  lean.frame = there ? 0 : requestAnimationFrame(leanStep);
}
function leanTo(x, y) { lean.toX = x; lean.toY = y; if (!lean.frame) lean.frame = requestAnimationFrame(leanStep); }
scene.addEventListener('pointermove', e => {
  if (e.target.closest('.look, .picker, .floor')) { leanTo(0, 0); return; }      // (choosing in a panel must not move the scene)
  const r = scene.getBoundingClientRect();
  leanTo((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1);
});
scene.addEventListener('pointerleave', () => leanTo(0, 0));
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !visible) return;
  if (!$('snapList').hidden) closeSnapshots();
  else if (!$('presetList').hidden) closePresets();
  else if (picking) closePicker(); else if (lookOpen) closeLook(); else ask('exit');          // Escape closes a list first, then Focus Mode
});
addEventListener('resize', place);

}
