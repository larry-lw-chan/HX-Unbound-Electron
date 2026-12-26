import { useMemo } from 'react';
import { useFocus } from '../FocusContext.jsx';

// All of Focus mode's read-only look helpers in one place. They are rebuilt when the server
// reading (catalog / state / look) changes, and never touch the DOM or a window global.
export function createFocusLook(catalog, state, look) {
  const model = block => (catalog.models && catalog.models[block.model])
    || {name: block.model, category: '', key: '', tint: [152, 152, 152], pictures: [], scene: null, params: []};
  const isNam = block => !!(catalog.nam && catalog.nam.includes(block.model));
  const namKinds = () => (catalog.nam_kinds && catalog.nam_kinds.length ? catalog.nam_kinds : [{name: 'NAM', gears: []}]);
  const namKind = taken => {
    const kinds = namKinds();
    return (kinds.find(kind => kind.gears.includes((taken && taken.gear) || '')) || kinds[kinds.length - 1]).name;
  };
  const capture = block => {
    if (!isNam(block) || !Number.isInteger(block.slot)) return null;
    return (state.captures || []).find(c => c.slot === block.slot)
      || {slot: block.slot, name: 'IR slot ' + block.slot, icon: ''};
  };
  const kindOf = block => {
    const taken = capture(block);
    return taken && taken.name && 'gear' in taken ? namKind(taken) : model(block).category;
  };
  const ownPictures = block => {
    const taken = capture(block);
    if (taken && taken.icon) {
      return ((catalog.captures && catalog.captures.pictures) || [])
        .map(url => url.replace('{icon}', encodeURIComponent(taken.icon))).concat(model(block).pictures || []);
    }
    return model(block).pictures || [];
  };
  const presetKey = () => state && state.preset && Number.isInteger(state.preset.setlist) && Number.isInteger(state.preset.number)
    ? state.preset.setlist + ':' + state.preset.number : null;
  const keptLook = () => (look && presetKey() && look.presets[presetKey()]) || null;
  const presetLook = () => {
    const kept = keptLook();
    return kept && state.preset && kept.name === (state.preset.name || '') ? kept : null;
  };
  const blockKey = block => isNam(block) && Number.isInteger(block.slot) ? 'slot:' + block.slot : block.model;
  const ownLook = block => { const mine = presetLook(); return (mine && mine.blocks[blockKey(block)]) || {}; };
  const usable = name => name && catalog.scenes && catalog.scenes[name] ? name : null;
  const defaultScene = block => {
    const m = model(block);
    return look ? usable(look.assign.category[m.key]) || usable(look.assign.default) || m.scene : m.scene;
  };
  const sceneOf = block => {
    const mine = presetLook(), whole = mine && usable(mine.scene), under = whole || defaultScene(block);
    const own = usable(ownLook(block).scene);
    if (own && own !== under) return {name: own, from: 'own'};
    return whole ? {name: whole, from: 'preset'} : {name: under, from: 'default'};
  };
  const givenPicture = block => {
    const id = ownLook(block).picture;
    return id && catalog.pictures && catalog.pictures[id] ? id : null;
  };
  const ownPictureId = block => {
    const taken = capture(block);
    return taken && taken.icon ? 'capture:' + taken.icon : model(block).picture || null;
  };
  const pictures = block => {
    const given = givenPicture(block);
    return given ? catalog.pictures[given].urls : ownPictures(block);
  };
  const ordered = () => {
    const groups = [];
    for (const dsp of [0, 1]) {
      const here = state.blocks.filter(b => b.dsp === dsp);
      const blocks = here.filter(b => /^block/.test(b.id));
      const selected = state.selected && state.selected.dsp === dsp ? state.selected.id : '';
      if (!blocks.length && !selected && dsp === 1) continue;
      const parallel = blocks.some(b => b.path === 1);
      const middle = blocks.concat(parallel ? here.filter(b => b.id === 'split' || b.id === 'join') : [])
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)
          || (a.id === 'split' ? -1 : b.id === 'split' ? 1 : 0) || a.path - b.path);
      const pick = id => here.filter(b => b.id === id && (id === 'inputA' || id === 'outputA' || id === selected));
      groups.push([...pick('inputA'), ...pick('inputB'), ...middle,
        ...(parallel ? [] : here.filter(b => (b.id === 'split' || b.id === 'join') && b.id === selected)),
        ...pick('outputA'), ...pick('outputB')]);
    }
    return groups;
  };
  const current = () => {
    if (!state || !state.blocks || !state.blocks.length || !state.selected) return null;
    return state.blocks.find(b => b.dsp === state.selected.dsp && b.id === state.selected.id) || null;
  };
  const controlsOf = block => (model(block).params || []).filter(p => !(isNam(block) && p.id === 'Index'));
  const sceneThumb = name => {
    const sc = catalog.scenes && catalog.scenes[name];
    return sc ? (sc.small ? sc.small.picture : sc.pictures[sc.pictures.length - 1]) : '';
  };
  const presetRef = () => ({setlist: state.preset.setlist, number: state.preset.number});
  const presetTitle = () => String(state.preset.number).padStart(3, '0') + ' ' + (state.preset.name || '');
  const defaultScenes = () => [...(look ? look.categories : []), ['default', 'Everything else']];
  const floorAsk = (doing, more) => {};
  return {
    model, isNam, namKinds, namKind, kindOf, capture, ownPictures, presetKey, keptLook, presetLook,
    blockKey, ownLook, usable, defaultScene, sceneOf, givenPicture, ownPictureId, pictures, ordered,
    current, controlsOf, sceneThumb, presetRef, presetTitle, defaultScenes,
  };
}

export function useFocusLook() {
  const {catalog, state, look} = useFocus();
  return useMemo(() => createFocusLook(catalog, state, look), [catalog, state, look]);
}
