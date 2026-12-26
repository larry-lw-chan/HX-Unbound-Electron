import { JACK } from '../picker/ModelCapturePicker.jsx';

export default function EndpointPicker({endpoint, actions}) {
  if (!endpoint) return null;
  const {block, input, side, choices, lined, replaced} = endpoint;
  const icon = <span className="pic io" style={{width: 90, height: 90, display: 'grid', placeItems: 'center', color: '#9aa1ae'}}
    dangerouslySetInnerHTML={{__html: JACK}} />;
  const routeName = choices.find(choice => choice.on);
  return (
    <>
      <div className="card">
        <div className="pic io" style={{width: 90, height: 90, color: '#9aa1ae'}} dangerouslySetInnerHTML={{__html: JACK}} />
        <div>
          <h4>{side} {block.block.id.endsWith('B') ? 'B' : 'A'}: {routeName ? routeName.name : 'None'}</h4>
          <p style={{color: 'var(--dim)'}}>Path {block.block.dsp + 1}{block.block.id.endsWith('B') ? ' · lane B' : ''}</p>
        </div>
        {lined ? (
          <>
            <div className="swapbox">
              <span className="swappic io" dangerouslySetInnerHTML={{__html: JACK}} />
              <div><small>Replace with</small><b>{lined.name}</b><span>{lined.full !== lined.name ? lined.full : side + ' of path ' + (block.block.dsp + 1)}</span></div>
            </div>
            <button className="btn pri swapgo" title={'Set ' + side.toLowerCase() + ' to ' + lined.full + ' (Enter)'}
              onClick={() => actions.inspectorEndpointChoose(lined.route)}>Replace</button>
          </>
        ) : null}
        {!lined && replaced ? <div className="swapnote"><b>Replaced {replaced.was}.</b><span>Undo in the top bar puts it back.</span></div> : null}
        <span className="hint">{lined ? 'Click another to line it up, or close.' : replaced ? 'Click another to line it up, or close.' : 'Click one to line it up here. Double-click it, or press Enter, to set it at once.'}</span>
        <div className="btnrow"><button className="btn" title="Close (Esc)" onClick={() => actions.inspectorClose()}>Close</button></div>
      </div>
      <div className="pgrid">
        <div className="phead"><span className="room">Where path {block.block.dsp + 1} {input ? 'takes its signal from' : 'sends its signal'}</span></div>
        <div className="cards ends">
          {choices.map(choice => (
            <button key={choice.route} className={'mc' + (choice.on ? ' on' : '') + (choice.selected ? ' sel' : '')}
              title={choice.full + (choice.on ? '' : '\nClick to line it up, double-click to set it at once')}
              onClick={() => actions.inspectorEndpoint(choice, 'click')}
              onDoubleClick={() => actions.inspectorEndpoint(choice, 'double')}>
              <span className="pic io" style={{width: '100%', height: 58, display: 'grid', placeItems: 'center', color: 'var(--dim)'}}
                dangerouslySetInnerHTML={{__html: JACK}} />
              <i className="num">{choice.on ? 'in use' : ''}</i><span>{choice.name}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
