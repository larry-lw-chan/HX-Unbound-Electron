import FallbackImage from '../../shared/components/FallbackImage.jsx';
import { useFocus } from '../FocusContext.jsx';
import { useFocusLook } from '../hooks/useFocusLook.js';

export default function FocusChainStrip() {
  const {catalog, state, ask} = useFocus();
  const look = useFocusLook();
  if (!catalog || !state) return null;
  const now = look.current();
  const groups = look.ordered();
  return (
    <nav className="chain" id="chain" aria-label="Signal chain">
      {groups.map((group, index) => (
        <span key={index} style={{display: 'contents'}}>
          {index ? <span className="mark">DSP 2</span> : null}
          <div className="run">
            {group.map(b => {
              const m = look.model(b), taken = look.capture(b);
              const Split = b.id === 'split' || b.id === 'join';
              const className = 'blk' + (b === now ? ' sel' : '') + (b.enabled ? '' : ' off')
                + (b.path === 1 && /^block/.test(b.id) ? ' low' : '');
              const content = (
                <>
                  <span className="pic">
                    <FallbackImage urls={look.pictures(b)} small alt="" />
                  </span>
                  <span className="nm">{taken ? taken.name : m.name}</span>
                </>
              );
              const title = m.name + (taken ? ', ' + taken.name : '') + (b.enabled ? '' : ' (bypassed)');
              const style = {'--c': (m.tint || []).join(' ')};
              return Split ? (
                <div key={b.dsp + b.id} className={className} style={style} title={title}>{content}</div>
              ) : (
                <button key={b.dsp + b.id} className={className} style={style} title={title}
                  onClick={() => ask('select', {dsp: b.dsp, id: b.id})}>{content}</button>
              );
            })}
          </div>
        </span>
      ))}
    </nav>
  );
}
