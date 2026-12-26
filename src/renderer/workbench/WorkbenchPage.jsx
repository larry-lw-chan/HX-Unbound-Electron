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
import WorkbenchLeaveDialog from './components/WorkbenchLeaveDialog.jsx';
import Tuner from './components/Tuner.jsx';
import { WorkbenchProvider, useWorkbench } from './WorkbenchContext.jsx';

function WorkbenchShell() {
  const {ui, dispatch} = useWorkbench();
  const frame = ui.view || {};
  const appClass = 'app lay-' + (frame.layout || 'workbench')
    + (frame.full ? ' full' : '') + (frame.half ? ' half' : '') + (frame.drawer ? ' with-drawer' : '');
  useEffect(() => {
    const prevent = event => event.preventDefault();
    addEventListener('dragstart', prevent);
    return () => removeEventListener('dragstart', prevent);
  }, []);
  return (
    <div className={appClass}>
      <StickyNote text={ui.sticky} onDismiss={() => dispatch({type: 'sticky', text: ''})} />
      <WorkbenchConfirm />
      <KnobDefs />
      <WorkbenchPicturePicker />
      <WorkbenchLeaveDialog />
      <Tuner />
      <StageScene />
      <WorkbenchHeader />
      <WorkbenchSide />
      <WorkbenchBoard />
      <WorkbenchInspector />
      <WorkbenchTool />
      <WorkbenchView />
      <WorkbenchFirmwareNote />
    </div>
  );
}

export default function WorkbenchPage() {
  return (
    <WorkbenchProvider>
      <WorkbenchShell />
    </WorkbenchProvider>
  );
}
