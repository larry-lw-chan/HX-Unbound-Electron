import { useWorkbench } from '../WorkbenchContext.jsx';
import { useTunerAudio } from '../hooks/useTunerAudio.js';

export default function Tuner() {
  const {ui, dispatch} = useWorkbench();
  if (!ui.tunerOpen) return null;
  return <TunerPanel onClose={() => dispatch({type: 'ui', patch: {tunerOpen: false}})} />;
}

function TunerPanel({onClose}) {
  const {device, inputs, reading, setDevice} = useTunerAudio(true);
  const color = reading.cents === null ? '' : Math.abs(reading.cents) <= 5 ? '#d7ed65' : Math.abs(reading.cents) <= 15 ? '#f0c94a' : '';
  const left = 50 + Math.max(-50, Math.min(50, reading.cents || 0));
  return (
    <div className="tnr" role="dialog" aria-label="Tuner">
      <div className="tnr-head"><span>Tuner</span><button type="button" aria-label="Close the tuner" onClick={onClose}>Close</button></div>
      <div className="tnr-main">
        <div className="tnr-note" style={{color}}>{reading.note}</div>
        <div className="tnr-read">{reading.detail}</div>
      </div>
      <div className="tnr-bar"><i style={{left: left + '%'}} /></div>
      <div className="tnr-scale"><span>-50</span><span>0</span><span>+50</span></div>
      <select aria-label="Audio input" value={device} onChange={event => setDevice(event.target.value)}>
        {inputs.length ? inputs.map(input => <option key={input.id} value={input.id}>{input.label}</option>) : <option value="">Audio input</option>}
      </select>
    </div>
  );
}
