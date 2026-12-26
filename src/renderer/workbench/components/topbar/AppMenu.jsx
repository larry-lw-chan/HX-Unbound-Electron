import { useWorkbench } from '../../WorkbenchContext.jsx';

const TICK = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5l3 3 6-7"/></svg>';

function MenuItem({item, onClick}) {
  return (
    <button onClick={onClick}>
      <span>{item.words}{item.note ? <small>{item.note}</small> : null}</span>
      {item.switch ? <i className={'sw' + (item.on ? ' on' : '')} /> : null}
    </button>
  );
}

export default function AppMenu() {
  const {ui, actions} = useWorkbench();
  const menu = ui.appMenu;
  const act = actions.current || {};
  if (!menu) return <div className="drop menu" id="menu" hidden />;
  return (
    <div className="drop menu lay4" id="menu">
      <h6>Layout</h6>
      {menu.layouts.map(card => (
        <button key={card.name} className={'lay' + (card.on ? ' on' : '')} aria-pressed={card.on}
          disabled={!card.ready} onClick={() => act.menuLayout && act.menuLayout(card.name)}>
          <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: card.thumb}} />
          <span>
            <b>{card.label}{card.tag ? <em>{card.tag}</em> : null}{!card.ready ? <em>later</em> : null}</b>
            <small>{card.words}</small>
          </span>
          {card.on
            ? <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: TICK}} />
            : <i />}
        </button>
      ))}
      <p className="same">Every layout has the same tools and does the same things. Focus Mode is the same from all of them.</p>
      {menu.menuRow ? (
        <>
          <hr />
          <MenuItem item={{
            id: 'menuBar', words: "Show HX Edit's menu bar",
            note: 'File, Edit, Snapshots, Window, Help, Devices', switch: true, on: menu.menuBar,
          }} onClick={() => act.menuItem && act.menuItem('menuBar')} />
        </>
      ) : null}
      <hr />
      <MenuItem item={{
        id: 'realNames', words: 'Real gear names',
        note: 'Amps and effects by the gear they model. Applies the next time you start the editor.',
        switch: true, on: menu.realNames,
      }} onClick={() => act.menuItem && act.menuItem('realNames')} />
      <hr />
      <MenuItem item={{id: 'toneKey', words: 'TONE3000 key', note: 'Change or remove the saved publishable key'}}
        onClick={() => act.menuItem && act.menuItem('toneKey')} />
      <MenuItem item={{id: 'checkSlots', words: menu.checkLabel,
        note: 'Read every slot back from the Floor, ignoring what this PC remembers'}}
        onClick={() => act.menuItem && act.menuItem('checkSlots')} />
    </div>
  );
}
