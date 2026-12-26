import { useEffect, useRef, useState } from 'react';
import { workbenchNameTyped } from '../../logic/index.js';
import { useWorkbench } from '../../WorkbenchContext.jsx';

const PEN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3-8 8H2.5v-3z"/><path d="M9 4l3 3"/></svg>';

export default function SnapshotBar() {
  const {ui, actions} = useWorkbench();
  const data = ui.snapshots;
  const rename = ui.snapshotRename;
  const [value, setValue] = useState(rename ? rename.value : '');
  const inputRef = useRef(null);
  useEffect(() => {
    if (!rename) return;
    setValue(rename.value);
    requestAnimationFrame(() => {
      if (!inputRef.current) return;
      inputRef.current.focus();
      inputRef.current.select();
    });
  }, [rename && rename.index]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="snaps" id="snaps" hidden />;
  const act = actions.current || {};
  const cancel = () => act.cancelSnapshotRename && act.cancelSnapshotRename();
  const finish = () => act.finishSnapshotRename && act.finishSnapshotRename(value);
  return (
    <div className="snaps" id="snaps" hidden={data.hidden}>
      {(data.items || []).map(item => {
        const renaming = !!rename && rename.index === item.index;
        return (
          <button key={item.index} data-index={item.index}
            className={(item.on ? 'on ' : '') + (renaming ? 'naming' : '')}
            title={renaming ? undefined : 'Snapshot ' + (item.index + 1) + (item.name ? ': ' + item.name : '') + ' (double-click to rename)'}
            onClick={() => { if (!renaming && !rename) act.snapshot && act.snapshot(item.index); }}
            onDoubleClick={() => { if (!rename) act.beginSnapshotRename && act.beginSnapshotRename(item.index); }}>
            {renaming ? (
              <>
                <b className="num">{item.index + 1}</b>
                <input ref={inputRef} value={value} maxLength={rename.limit} spellCheck={false}
                  aria-label={'Snapshot ' + (item.index + 1) + ' name'}
                  onChange={event => setValue(workbenchNameTyped(event.target.value, rename.limit))}
                  onKeyDown={event => {
                    event.stopPropagation();
                    if (event.key === 'Enter') { event.preventDefault(); finish(); }
                    else if (event.key === 'Escape') { event.preventDefault(); cancel(); }
                  }}
                  onBlur={cancel}
                  onClick={event => event.stopPropagation()}
                  onDoubleClick={event => event.stopPropagation()} />
                <em>{[...value].length}/{rename.limit}</em>
              </>
            ) : (
              <>
                <b className="num">{item.index + 1}</b>
                <span>{item.name}</span>
                <i className="pen" title="Rename this snapshot"
                  onClick={event => {
                    event.stopPropagation();
                    if (!rename && act.beginSnapshotRename) act.beginSnapshotRename(item.index);
                  }}
                  dangerouslySetInnerHTML={{__html: PEN}} />
              </>
            )}
          </button>
        );
      })}
      {data.more && !rename ? (
        <button className="grp" title={data.otherTitle}
          onClick={() => act.snapGroup && act.snapGroup(data.group ? 0 : 1)}>
          <b>{data.otherLabel}</b>
        </button>
      ) : null}
    </div>
  );
}
