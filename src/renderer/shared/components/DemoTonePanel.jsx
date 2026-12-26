import { useState } from 'react';
import { useOptionalHostBridge } from '../host/useHostBridge.js';

export const DEMO_TONE_SAMPLES = [
  {slot: 1, name: 'Brit Gold Demo', detail: 'Amp · crunchy British combo'},
  {slot: 2, name: 'US Deluxe Demo', detail: 'Amp · clean American vintage'},
  {slot: 3, name: 'Warm Bass Demo', detail: 'Amp · round studio bass'},
];

export default function DemoTonePanel({ask: askProp} = {}) {
  const bridge = useOptionalHostBridge();
  const ask = askProp || bridge.ask;
  const [status, setStatus] = useState('');
  return (
    <section className="demo-tone">
      <h2>TONE3000 · demo selection</h2>
      <p>Three sample captures to assign to the selected block. Visual preview only: no audio and no network.</p>
      <div className="demo-tones">
        {DEMO_TONE_SAMPLES.map(sample => (
          <article className="demo-tone-card" key={sample.slot}>
            <b>{sample.name}</b>
            <small>{sample.detail}</small>
            <button type="button" onClick={() => setStatus('Visual preview only: no sound in the offline demo.')}>Preview</button>
            <button type="button" onClick={() => ask('demoTone', {slot: sample.slot})}>Assign to block</button>
          </article>
        ))}
      </div>
      <div className="demo-tone-status" role="status">{status}</div>
    </section>
  );
}
