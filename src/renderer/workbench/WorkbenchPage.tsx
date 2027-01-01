// Workbench page shell: wraps the editor in its provider and mounts the top bar, chain, inspector, drawers, and overlays.

import { useEffect } from "react";
import WorkbenchHeader from "./components/topbar/WorkbenchHeader";
import WorkbenchSide from "./components/drawers/WorkbenchSide";
import WorkbenchBoard from "./components/chain/WorkbenchBoard";
import WorkbenchInspector from "./components/inspector/WorkbenchInspector";
import WorkbenchTool from "./components/WorkbenchTool";
import WorkbenchView from "./components/WorkbenchView";
import WorkbenchFirmwareNote from "./components/WorkbenchFirmwareNote";
import StageScene from "./components/chain/StageScene";
import StickyNote from "../shared/components/StickyNote";
import WorkbenchConfirm from "./components/WorkbenchConfirm";
import KnobDefs from "./components/KnobDefs";
import WorkbenchPicturePicker from "./components/WorkbenchPicturePicker";
import WorkbenchLeaveDialog from "./components/WorkbenchLeaveDialog";
import Tuner from "./components/Tuner";
import AuxOverlay from "./components/floor-parity/AuxOverlay";
import { WorkbenchProvider, useWorkbenchRuntime, useWorkbenchStore } from "./WorkbenchContext";

/** Implements the `WorkbenchShell` helper in the workbench page module. */
function WorkbenchShell() {
  const { store } = useWorkbenchRuntime();
  const frame = useWorkbenchStore((state) => state.view) || {};
  const sticky = useWorkbenchStore((state) => state.sticky);
  const appClass =
    "app lay-" +
    (frame.layout || "workbench") +
    (frame.full ? " full" : "") +
    (frame.half ? " half" : "") +
    (frame.drawer ? " with-drawer" : "");
  useEffect(() => {
    /** Implements the `prevent` helper in the workbench page module. */
    const prevent = (event: Event): void => event.preventDefault();
    addEventListener("dragstart", prevent);
    return () => removeEventListener("dragstart", prevent);
  }, []);
  return (
    <div className={appClass}>
      <StickyNote text={sticky} onDismiss={() => store.getState().setSticky("")} />
      <WorkbenchConfirm />
      <KnobDefs />
      <WorkbenchPicturePicker />
      <WorkbenchLeaveDialog />
      <Tuner />
      <AuxOverlay />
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

/** Implements the `WorkbenchPage` helper in the workbench page module. */
export default function WorkbenchPage() {
  return (
    <WorkbenchProvider>
      <WorkbenchShell />
    </WorkbenchProvider>
  );
}
