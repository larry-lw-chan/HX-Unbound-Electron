import { useEffect } from 'react';
import { useWorkbench } from '../WorkbenchContext.jsx';

export default function WorkbenchView() {
  const {ui, actions} = useWorkbench();
  const header = ui.viewHeader;
  useEffect(() => {
    if (header && actions.current && actions.current.drawMini) actions.current.drawMini();
  }, [header, actions]);
  const act = actions.current || {};
  return (
    <section className="vw" id="vw" hidden={!header}>
      <header className="vhead" id="vhead">
        {header ? (
          <>
            <h2>{header.title}</h2>
            <span className="sub">{header.sub}</span>
            <span className="sp" />
            <div className="mini" />
            {header.canShrink ? (
              <button className="btn" onClick={() => act.setView && act.setView('shrink')}>
                <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: header.shrinkIcon}} />
                {header.shrinkWords}
              </button>
            ) : null}
            <button className="btn" onClick={() => act.setView && act.setView('back')}
              title="Back to the chain (Esc)">
              <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: header.backIcon}} />
              Back to the chain
            </button>
          </>
        ) : null}
      </header>
      <div className="vbody" id="vbody" />
    </section>
  );
}
