import { useEffect, useRef, useState } from 'react';
import { useFocus } from '../FocusContext.jsx';
import { useFocusLook } from '../hooks/useFocusLook.js';
import { useGearCutout } from '../hooks/useGearCutout.js';

function focusGearBox(G, shape, widest) {
  // {w, h} of the gear's box for a picture `shape` wide per high, where G is the height of tall gear.
  if (!(shape > 1)) return {w: G, h: G};
  let h = G / Math.pow(shape, .4), w = h * shape;
  if (w > widest) { w = widest; h = w / shape; }
  return {w, h};
}

export default function FocusStage({sceneRef}) {
  const {catalog, state, look: lookData, picking, lookOpen, dispatch, ask} = useFocus();
  const look = useFocusLook();
  const block = look && look.current();
  const m = block && look.model(block);
  const taken = block && look.capture(block);
  const urls = block ? look.pictures(block) : [];
  const gearRef = useRef(null), shadowRef = useRef(null), canvasRef = useRef(null);
  const plateRefs = [useRef(null), useRef(null)];
  const plateState = useRef({on: 0, names: [null, null]});
  const [plateOn, setPlateOn] = useState(0);
  const [frames, setFrames] = useState([null, null]);
  const {drawn, found} = useGearCutout(urls, [canvasRef]);
  const sceneName = block ? look.sceneOf(block).name : null;

  // Two scene plates cross-fade; a missing large picture falls back to the scene's small one.
  useEffect(() => {
    if (!catalog) return;
    const mine = plateState.current;
    if (mine.names[mine.on] === sceneName) return;
    if (!sceneName || !catalog.scenes[sceneName]) {
      mine.names = [null, null]; mine.on = 0;
      setPlateOn(0); setFrames([null, null]);
      return;
    }
    const next = mine.on ^ 1;
    mine.names[next] = sceneName; mine.on = next;
    setFrames(old => { const copy = [...old]; copy[next] = catalog.scenes[sceneName]; return copy; });
    setPlateOn(next);
  }, [sceneName, catalog]);

  // Size and place the gear and each plate as the original Focus view did: the focus point of
  // the scene lands under the gear's base, and the open Look panel narrows the stage.
  useEffect(() => {
    const place = () => {
      const scene = sceneRef && sceneRef.current;
      const gear = gearRef.current, shadow = shadowRef.current, picture = canvasRef.current;
      if (!scene || !gear || !picture) return;
      const full = scene.clientWidth, H = scene.clientHeight;
      const panel = document.getElementById('look');
      const W = full - (lookOpen && panel ? panel.offsetWidth : 0);
      const G = Math.max(180, Math.min(H * .72, W * .46, 680)), base = Math.round(H * .84);
      const shape = picture.width > 1 ? picture.width / picture.height : 1;
      const box = focusGearBox(G, shape, Math.min(W * .56, G * 1.6));
      Object.assign(gear.style, {width: box.w + 'px', height: box.h + 'px', left: (W - box.w) / 2 + 'px', top: base - box.h + 'px'});
      if (picture.width > 1 && shadow) shadow.style.width = Math.min(box.w, box.h * shape) * 1.12 + 'px';
      frames.forEach((frame, index) => {
        const plate = plateRefs[index].current, img = plate && plate.firstElementChild;
        if (!frame || !img) return;
        const s = Math.max(full / frame.w, H / frame.h) * frame.zoom * 1.03, w = frame.w * s, h = frame.h * s;
        const x = Math.min(Math.max(frame.focus[0] * w - W / 2, 12), Math.max(12, w - full - 12));
        const y = Math.min(Math.max(frame.focus[1] * h - (base - G * .09), 8), Math.max(8, h - H - 8));
        Object.assign(img.style, {width: w + 'px', height: h + 'px', left: -x + 'px', top: -y + 'px'});
        plate.style.setProperty('--gain', frame.gain);
      });
    };
    place();
    const scene = sceneRef && sceneRef.current;
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    if (scene && observer) observer.observe(scene);
    addEventListener('resize', place);
    return () => {
      if (observer) observer.disconnect();
      removeEventListener('resize', place);
    };
  }, [sceneRef, frames, lookOpen, drawn]);

  // A new cutout arrives (the block changed or its picture loaded): replay the small arrival.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !found) return;
    canvas.classList.remove('in');
    void canvas.offsetWidth;
    canvas.classList.add('in');
  }, [drawn, found]);

  // The scene leans a little with the pointer and drifts back to rest. This is the same eased
  // requestAnimationFrame loop as the old controller, now scoped to this component's lifetime.
  useEffect(() => {
    const scene = sceneRef && sceneRef.current;
    if (!scene) return undefined;
    const lean = {x: 0, y: 0, toX: 0, toY: 0, frame: 0};
    const step = () => {
      const rate = lean.toX === 0 && lean.toY === 0 ? .018 : .03;
      lean.x += (lean.toX - lean.x) * rate; lean.y += (lean.toY - lean.y) * rate;
      const there = Math.abs(lean.toX - lean.x) < .002 && Math.abs(lean.toY - lean.y) < .002;
      if (there) { lean.x = lean.toX; lean.y = lean.toY; }
      scene.style.setProperty('--px', lean.x.toFixed(4)); scene.style.setProperty('--py', lean.y.toFixed(4));
      lean.frame = there ? 0 : requestAnimationFrame(step);
    };
    const leanTo = (x, y) => { lean.toX = x; lean.toY = y; if (!lean.frame) lean.frame = requestAnimationFrame(step); };
    const move = event => {
      if (event.target.closest('.look, .picker, .floor')) { leanTo(0, 0); return; }
      const r = scene.getBoundingClientRect();
      leanTo((event.clientX - r.left) / r.width * 2 - 1, (event.clientY - r.top) / r.height * 2 - 1);
    };
    const leave = () => leanTo(0, 0);
    scene.addEventListener('pointermove', move);
    scene.addEventListener('pointerleave', leave);
    return () => {
      scene.removeEventListener('pointermove', move);
      scene.removeEventListener('pointerleave', leave);
      if (lean.frame) cancelAnimationFrame(lean.frame);
      scene.style.removeProperty('--px'); scene.style.removeProperty('--py');
    };
  }, [sceneRef]);

  const pick = kind => {
    if (picking === kind) { dispatch({type: 'close-picker'}); return; }
    if (!block) return;
    dispatch({
      type: 'open-picker', kind,
      pickedKind: kind === 'capture' || look.isNam(block) ? 'NAM' : look.model(block).category,
    });
  };

  let hintText = 'Waiting for HX Edit.';
  if (state) {
    hintText = !state.blocks.length ? 'Waiting for a preset from HX Edit.'
      : state.blocks.some(item => /^block/.test(item.id))
        ? 'Select a block above, or on the Floor.'
        : 'This preset has no blocks yet. Pick its input or output above, or add a block in the editor.';
  }

  return (
    <>
      {[0, 1].map(index => (
        <div key={index} className={'plate' + (plateOn === index ? ' on' : '')} ref={plateRefs[index]}>
          <img alt="" src={(frames[index] && frames[index].pictures && frames[index].pictures[0]) || undefined}
            onError={event => {
              const frame = frames[index];
              if (frame && frame.small && event.currentTarget.getAttribute('src') !== frame.small.picture) {
                setFrames(old => { const copy = [...old]; copy[index] = frame.small; return copy; });
              } else {
                event.currentTarget.removeAttribute('src');
              }
            }} />
        </div>
      ))}
      <div className="veil" />
      <div className="gear" id="gear" ref={gearRef}>
        <div className="halo" />
        <div className="shadow" id="shadow" ref={shadowRef} />
        <canvas id="gearPicture" ref={canvasRef} style={{opacity: found ? 1 : 0}} />
      </div>
      <div className="hint" id="hint" hidden={!!block}><b>Focus Mode</b><span id="hintText">{hintText}</span></div>
      <div className={'title' + (taken ? ' named' : '')}
        style={{'--fit': taken ? Math.max(.52, Math.min(1, 20 / taken.name.length)).toFixed(3) : 1}}>
        <div className="cat" id="cat">{block ? look.kindOf(block) || 'Block' : ''}</div>
        <button className="model" id="modelButton" title="Change the model"
          disabled={!block || !/^block/.test(block.id)} onClick={() => pick('model')}>
          <span id="modelName">{m ? m.name : ''}</span>
          <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5" /></svg>
        </button>
        <button className="capture" id="captureButton" title="Change the capture" hidden={!taken} onClick={() => pick('capture')}>
          <span id="captureName">{taken ? taken.name : ''}</span>
          <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5" /></svg>
        </button>
      </div>
    </>
  );
}
