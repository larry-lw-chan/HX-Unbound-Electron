import ParamControl from '../../shared/controls/ParamControl.jsx';
import { useFocus } from '../FocusContext.jsx';
import { useFocusLook } from '../hooks/useFocusLook.js';

export default function FocusDeck() {
  const {catalog, state, ask} = useFocus();
  const look = useFocusLook();
  const block = look && look.current();
  const m = block ? look.model(block) : null;
  const list = block ? look.controlsOf(block) : [];
  return (
    <section className="deck" id="deck" aria-label="Block controls">
      <div className="bypass" id="bypass" hidden={!block || m.bypass !== true}>
        <button className="stomp" id="stomp" aria-pressed={!!block && block.enabled}
          title="Bypass" onClick={() => block && ask('set', {
            dsp: block.dsp, id: block.id, key: '@enabled', value: !block.enabled, phase: 'single',
          })} />
        <span id="stompText">{block ? (block.enabled ? 'On' : 'Bypassed') : ''}</span>
      </div>
      <div className={'controls' + (list.length > 11 ? ' s' : list.length > 8 ? ' m' : '')} id="controls">
        {block ? list.map(p => (
          <ParamControl key={`${block.dsp}|${block.id}|${p.id}`} catalog={catalog} state={state}
            ask={ask} param={p} block={block} />
        )) : null}
      </div>
    </section>
  );
}
