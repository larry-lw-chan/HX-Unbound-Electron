import { Fragment } from 'react';
import { createPortal } from 'react-dom';
import { useWorkbench } from '../WorkbenchContext.jsx';
import FallbackImage from '../../shared/components/FallbackImage.jsx';

function pictureUrls(library, catalog, ident) {
  if (!ident) return [];
  if (library && library.pictures && library.pictures[ident]) return [library.pictures[ident]];
  const patterns = (catalog && catalog.captures && catalog.captures.pictures) || [];
  return patterns.map(url => url.replace('{icon}', encodeURIComponent(ident)));
}

// The picture picker over the NAM library. It replaces a body-appended modal, so it uses a body
// portal and resolves its choices through the same `library` and `choose` asks.
export default function WorkbenchPicturePicker() {
  const {ui, dispatch, ask, library, catalog, confirm} = useWorkbench();
  const row = ui.picturePicker;
  if (!row) return null;
  const close = () => dispatch({type: 'picture-picker', row: null });
  const libAsk = (doing, value) => ask('library', {do: doing, id: row.id, value});
  const groups = (library && library.groups) || [];
  return createPortal(
    <div className="modal" onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="wide">
        <div className="lkrow">
          <b style={{fontSize: 16}}>Picture for {row.name}</b>
          <span style={{flex: 1}} />
          <button className="btn" title="A picture of your own from this PC (made 256 px; kept in the library)"
            onClick={() => { close(); ask('choose', {kind: 'picture', id: row.id}); }}>Upload a picture…</button>
          <button className="btn" title="The picture picked from its name and kind"
            onClick={() => { close(); libAsk('icon', ''); }}>Automatic</button>
          <button className="btn" onClick={close}>Cancel</button>
        </div>
        <div className="picks">
          {groups.map((group, index) => (
            <Fragment key={index}>
              <h6>{group.label}</h6>
              <div className="grid">
                {group.ids.map(ident => (
                  <button key={ident} title={ident} className={ident === row.icon && row.iconChosen ? 'on' : ''}
                    onClick={() => { close(); libAsk('icon', ident); }}>
                    <FallbackImage urls={pictureUrls(library, catalog, ident)} small loading="lazy" alt="" />
                    {group.uploaded ? (
                      <i title="Delete this uploaded picture (captures using it go back to their automatic one)"
                        onClick={async event => {
                          event.stopPropagation();
                          close();
                          if (await confirm('Delete this uploaded picture? Captures that use it go back to their automatic picture.', 'Delete')) {
                            ask('library', {do: 'iconDelete', id: null, value: ident});
                          }
                        }}>×</i>
                    ) : null}
                  </button>
                ))}
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
