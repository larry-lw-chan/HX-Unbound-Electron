import { Fragment } from 'react';
import FallbackImage from '../../../shared/components/FallbackImage.jsx';
import { useOptionalWorkbench } from '../../WorkbenchContext.jsx';

const SEARCH = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>';

function Row({data, row, actions, lifted}) {
  return (
    <button className={'caprow' + (row.on ? ' on' : '') + (lifted ? ' lifted' : '')} title={row.title}
      onPointerDown={event => actions.drawerLift && actions.drawerLift(data.which, row.item, event)}>
      {data.which === 'captures'
        ? <FallbackImage urls={row.pictureUrls} small alt="" />
        : <span className="irwave" dangerouslySetInnerHTML={{__html: data.irIcon}} />}
      <div><b>{row.name}</b><small>{row.sub}</small></div>
      <em className="num">{row.slotText}</em>
    </button>
  );
}

export default function LibraryDrawer({data, actions} = {}) {
  const context = useOptionalWorkbench();
  if (!data) return null;
  const act = actions || {};
  const drag = context && context.ui.libraryDrag;
  return (
    <>
      <h3>{data.title}
        <span>{data.countText}
          {data.canManage ? (
            <button className="xb" title="Manage them in the NAM library" aria-label="Manage them in the NAM library"
              onClick={() => act.drawerManage && act.drawerManage()}
              dangerouslySetInnerHTML={{__html: data.expandIcon}} />
          ) : null}
        </span>
      </h3>
      <label className="find">
        <span style={{display: 'contents'}} dangerouslySetInnerHTML={{__html: SEARCH}} />
        <input type="search" placeholder={data.search} aria-label={data.search} value={data.query}
          onChange={event => act.drawerQuery && act.drawerQuery(event.target.value)} />
      </label>
      <div className="kindchips">
        {data.kinds ? data.chips.map(chip => (
          <button key={chip.group || 'all'} className={chip.on ? 'on' : ''}
            onClick={() => act.drawerChip && act.drawerChip(chip.group)}>
            {chip.label}<b className="num">{chip.count}</b>
          </button>
        )) : null}
      </div>
      <div className="caplist">
        {data.trouble ? <div className="none libtrouble">{data.trouble}</div> : null}
        {(data.rows || []).map((section, sectionIndex) => (
          <Fragment key={section.group || ('group' + sectionIndex)}>
            {section.group ? <div className="grp">{section.group}</div> : null}
            {section.rows.map(row => (
              <Row key={row.item.slot} data={data} row={row} actions={act}
                lifted={!!drag && drag.which === data.which && drag.slot === row.item.slot} />
            ))}
          </Fragment>
        ))}
        {data.empty ? <div className="none">{data.empty}</div> : null}
      </div>
      <div className="dfoot">{data.foot}</div>
    </>
  );
}
