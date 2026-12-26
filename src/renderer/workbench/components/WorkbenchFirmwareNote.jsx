import { useWorkbench } from '../WorkbenchContext.jsx';
import { workbenchFirmwareNote } from '../logic/index.js';

export default function WorkbenchFirmwareNote() {
  const {options, ui, dispatch} = useWorkbench();
  const text = workbenchFirmwareNote(options, ui.firmwareDismissed);
  return (
    <div className="fwnote" id="fwnote" role="status" hidden={!text}>
      <span>{text}</span>
      <button className="btn sm" id="fwnoteOk"
        onClick={() => dispatch({type: 'firmware-dismiss', text: String((options && options.firmwareNotice) || '')})}>OK</button>
    </div>
  );
}
