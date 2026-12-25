import WorkbenchHeader from './components/WorkbenchHeader.jsx';
import WorkbenchSide from './components/WorkbenchSide.jsx';
import WorkbenchBoard from './components/WorkbenchBoard.jsx';
import WorkbenchInspector from './components/WorkbenchInspector.jsx';
import WorkbenchTool from './components/WorkbenchTool.jsx';
import WorkbenchView from './components/WorkbenchView.jsx';
import WorkbenchFirmwareNote from './components/WorkbenchFirmwareNote.jsx';

export default function WorkbenchPage() {
  return (
    <>
      <div className="scene" id="stageScene" aria-hidden="true" hidden />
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
