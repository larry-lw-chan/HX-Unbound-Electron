import { useEffect, useRef, useState } from 'react';
import { workbenchNameTyped } from '../../logic/index.js';
import { useWorkbench } from '../../WorkbenchContext.jsx';

export default function PresetBar() {
  const {ui, actions} = useWorkbench();
  const data = ui.presetBar;
  const rename = ui.presetRename;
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
  }, [rename && rename.preset]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = actions.current || {};
  const cancel = () => act.cancelPresetRename && act.cancelPresetRename();
  const finish = () => act.finishPresetRename && act.finishPresetRename(value);
  const bar = data || {hasPreset: false, listed: false, number: '', name: 'Waiting for HX Edit', setlist: '\u00a0'};

  return (
    <div className="now">
      <button className="step" id="presetPrev" title="Previous preset" aria-label="Previous preset"
        disabled={!bar.hasPreset} onClick={() => !rename && act.presetPrev && act.presetPrev()}>
        <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2 4 7l5 5" /></svg>
      </button>
      <button className={'preset' + (rename ? ' naming' : '')} id="presetButton"
        title={bar.listed && !ui.presetListOpen ? 'Choose a preset' : ''} disabled={!bar.listed}
        aria-expanded={!!ui.presetListOpen}
        onClick={() => { if (!rename) act.togglePresetList && act.togglePresetList(); }}
        onDoubleClick={() => { if (!rename) act.beginPresetRename && act.beginPresetRename(); }}>
        <small id="setlist">{bar.setlist || '\u00a0'}</small>
        <strong>
          <b className="num" id="presetNum">{bar.number}</b>
          {rename ? (
            <span className="namebox" style={{maxWidth: 'none', overflow: 'visible'}}>
              <input ref={inputRef} value={value} maxLength={rename.limit} spellCheck={false}
                aria-label="Preset name"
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
            </span>
          ) : (
            <span id="presetName" title={bar.nameTitle || ''}>{bar.name}</span>
          )}
          <i id="edited" title="Changed since it was loaded" hidden={!bar.edited} />
        </strong>
      </button>
      <button className="pencil" id="presetRename" title="Rename the preset (F2, or double-click its name)" aria-label="Rename the preset"
        disabled={!bar.hasPreset || !!rename}
        onClick={() => !rename && act.beginPresetRename && act.beginPresetRename()}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 2.5l3 3-8 8H2.5v-3z" /><path d="M9 4l3 3" /></svg>
      </button>
      <button className="step" id="presetNext" title="Next preset" aria-label="Next preset"
        disabled={!bar.hasPreset} onClick={() => !rename && act.presetNext && act.presetNext()}>
        <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2l5 5-5 5" /></svg>
      </button>
    </div>
  );
}
