import { useEffect, useRef } from 'react';
import { FocusProvider, useFocus } from './FocusContext.jsx';
import { useFocusLook } from './hooks/useFocusLook.js';
import FocusHeader from './components/FocusHeader.jsx';
import FocusStage from './components/FocusStage.jsx';
import FocusLookPanel from './components/FocusLookPanel.jsx';
import FocusPicker from './components/FocusPicker.jsx';
import FocusFloorPreview from './components/FocusFloorPreview.jsx';
import FocusDeck from './components/FocusDeck.jsx';

function FocusShell() {
  const {state, lookOpen, picking, visible, dispatch, ask} = useFocus();
  const view = useFocusLook();
  const block = view.current();
  const sceneRef = useRef(null);

  // The page's outer class names belong to its layout, not to any one panel. Set them from the
  // same state the components render, so the scene and deck follow the selected block.
  useEffect(() => {
    const app = document.getElementById('app');
    if (!app) return;
    const m = block ? view.model(block) : null;
    app.classList.toggle('empty', !block);
    app.classList.toggle('off', !!block && !block.enabled);
    app.classList.toggle('looking', lookOpen);
    app.style.setProperty('--tint', block ? (m.tint || [152, 152, 152]).join(' ') : '152 152 152');
  }, [block, lookOpen, view]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (scene) scene.classList.toggle('picking', !!picking && !!block);
  }, [picking, block]);

  useEffect(() => {
    if (state && !block && picking) dispatch({type: 'close-picker'});
  }, [state, block, picking, dispatch]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return undefined;
    const down = event => {
      if (picking && !event.target.closest('.picker')) dispatch({type: 'close-picker'});
    };
    scene.addEventListener('pointerdown', down);
    return () => scene.removeEventListener('pointerdown', down);
  }, [picking, dispatch]);

  useEffect(() => {
    const prevent = event => event.preventDefault();
    addEventListener('dragstart', prevent);
    return () => removeEventListener('dragstart', prevent);
  }, []);

  useEffect(() => {
    const key = event => {
      if (event.key !== 'Escape' || !visible) return;
      if (picking) dispatch({type: 'close-picker'});
      else if (lookOpen) dispatch({type: 'close-look'});
      else ask('exit');
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [visible, picking, lookOpen, dispatch, ask]);

  return (
    <>
      <FocusHeader />
      <main className="scene" id="scene" ref={sceneRef}>
        <FocusStage sceneRef={sceneRef} />
        <FocusLookPanel />
        <FocusPicker />
        <FocusFloorPreview />
      </main>
      <FocusDeck />
    </>
  );
}

export default function FocusPage() {
  return (
    <FocusProvider>
      <FocusShell />
    </FocusProvider>
  );
}
