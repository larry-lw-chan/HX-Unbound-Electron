import { useEffect } from 'react';
import WorkbenchHeader from './components/topbar/WorkbenchHeader.jsx';
import WorkbenchSide from './components/drawers/WorkbenchSide.jsx';
import WorkbenchBoard from './components/chain/WorkbenchBoard.jsx';
import WorkbenchInspector from './components/inspector/WorkbenchInspector.jsx';
import WorkbenchTool from './components/WorkbenchTool.jsx';
import WorkbenchView from './components/WorkbenchView.jsx';
import WorkbenchFirmwareNote from './components/WorkbenchFirmwareNote.jsx';
import StageScene from './components/chain/StageScene.jsx';
import StickyNote from '../shared/components/StickyNote.jsx';
import WorkbenchConfirm from './components/WorkbenchConfirm.jsx';
import KnobDefs from './components/KnobDefs.jsx';
import WorkbenchPicturePicker from './components/WorkbenchPicturePicker.jsx';
import { WorkbenchProvider, useWorkbench } from './WorkbenchContext.jsx';
import { useWorkbenchRuntime } from './hooks/useWorkbenchRuntime.js';

function WorkbenchShell() {
  const {bridge, onServerMessage, dispatch, ui, confirm, actions} = useWorkbench();
  useWorkbenchRuntime(bridge, onServerMessage, dispatch, confirm, actions);
  useEffect(() => {
    const prevent = event => event.preventDefault();
    addEventListener('dragstart', prevent);
    return () => removeEventListener('dragstart', prevent);
  }, []);
  return (
    <>
      <StickyNote text={ui.sticky} onDismiss={() => dispatch({type: 'sticky', text: ''})} />
      <WorkbenchConfirm />
      <KnobDefs />
      <WorkbenchPicturePicker />
      <StageScene />
      <WorkbenchHeader />
      <WorkbenchSide />
      <WorkbenchBoard />
      <WorkbenchInspector />
      <WorkbenchTool />
      <WorkbenchView />
      <WorkbenchFirmwareNote />
    </>
  );
}

export default function WorkbenchPage() {
  return (
    <WorkbenchProvider>
      <WorkbenchShell />
    </WorkbenchProvider>
  );
}
