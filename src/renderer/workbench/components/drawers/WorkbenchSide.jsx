import { useWorkbench } from '../../WorkbenchContext.jsx';
import Rail from './Rail.jsx';
import PresetDrawer from './PresetDrawer.jsx';
import CaptureDrawer from './CaptureDrawer.jsx';
import IrDrawer from './IrDrawer.jsx';

export default function WorkbenchSide() {
  const {ui, actions} = useWorkbench();
  const drawer = (ui.view && ui.view.drawer) || '';
  let content = null;
  if (drawer === 'presets' && ui.presetDrawer) content = <PresetDrawer data={ui.presetDrawer} actions={actions} />;
  else if (drawer === 'captures' && ui.drawer) content = <CaptureDrawer data={ui.drawer} actions={actions} />;
  else if (drawer === 'irs' && ui.drawer) content = <IrDrawer data={ui.drawer} actions={actions} />;
  return (
    <div className="side" id="side">
      <Rail />
      <aside className="drawer" id="drawer" aria-label="On the Floor" hidden={!drawer}>{content}</aside>
    </div>
  );
}
