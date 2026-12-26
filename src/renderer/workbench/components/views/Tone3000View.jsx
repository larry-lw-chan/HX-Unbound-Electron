import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';
import DemoTonePanel from '../../../shared/components/DemoTonePanel.jsx';

const boot = typeof window !== 'undefined' ? (window.__HX_BOOT__ || {}) : {};

export default function Tone3000View({tone, ask, demo, onOpenLibrary} = {}) {
  const context = useOptionalWorkbench();
  const status = tone || (context && context.tone) || {};
  const send = ask || (context && context.ask);
  const isDemo = demo !== undefined ? demo : boot.demo;
  return (
    <div className="tonev" style={{maxWidth: 760, margin: '8px auto', padding: '8px 24px 24px',
      display: 'grid', gap: 14, alignContent: 'start'}}>
      <h2>TONE3000</h2>
      <p>TONE3000 opens in your browser. Sign in there, choose an A2 tone and the first compatible model is
        downloaded into your NAM library. Then open Library to put that capture on the Floor.</p>
      {status.running ? (
        <>
          <div className="waiting">{status.text || 'Waiting for your choice on TONE3000…'}</div>
          <button className="btn" onClick={() => send('tone', {do: 'cancel'})}>Cancel</button>
        </>
      ) : (
        <button className="btn pri" onClick={() => send('tone', {do: 'choose'})}>Browse TONE3000…</button>
      )}
      {status.error ? <p className="note2">{status.error}</p> : null}
      {!status.running && !status.done ? (
        <p className="note2">A saved Publishable Key is needed. Use Workbench → TONE3000 Publishable Key… to add or replace it.</p>
      ) : null}
      {status.done && status.identity ? (
        <p className="note2">Added to the NAM library: {status.model_name || status.tone_name || status.identity}
          {status.model_id ? ' · model ' + status.model_id : ''}</p>
      ) : null}
      {status.done && status.identity && onOpenLibrary ? (
        <button className="btn" onClick={onOpenLibrary}>Open the NAM library</button>
      ) : null}
      {isDemo ? <DemoTonePanel ask={send} /> : null}
    </div>
  );
}
