// Favorites panel: the saved-block list with use, copy, paste, rename, move, sort and delete controls.
// Presentational: the page passes the Favorites view and action callbacks.

import type { Favourite, FavouritesView } from "../../../../shared/types/floorAux";

interface FavoritesPanelActions {
  onUse?: (favourite: Favourite) => void;
  onCopy?: (favourite: Favourite) => void;
  onDelete?: (favourite: Favourite) => void;
  onRename?: (favourite: Favourite, name: string) => void;
  onMove?: (favourite: Favourite, by: -1 | 1) => void;
  onSort?: (by: "device" | "category" | "name") => void;
  onPaste?: () => void;
  onExport?: (favourite: Favourite) => void;
  onExportAll?: () => void;
  onExportFolder?: () => void;
  onImport?: () => void;
}

export interface FavoritesPanelProps {
  view: FavouritesView;
  actions?: FavoritesPanelActions;
}

/** One saved favourite row. */
function FavouriteRow({ favourite, actions }: { favourite: Favourite; actions?: FavoritesPanelActions }) {
  return (
    <li className="favourite-row" data-number={favourite.number}>
      <span className="favourite-number">{favourite.number}</span>
      <input
        className="favourite-name"
        aria-label={`Favourite ${favourite.number} name`}
        defaultValue={favourite.name}
        onBlur={(event) => actions?.onRename?.(favourite, event.target.value)}
      />
      <span className="favourite-category">{favourite.category ?? ""}</span>
      <button className="btn" onClick={() => actions?.onUse?.(favourite)}>
        Use
      </button>
      <button className="btn" onClick={() => actions?.onCopy?.(favourite)}>
        Copy
      </button>
      <button className="btn" onClick={() => actions?.onMove?.(favourite, -1)} aria-label="Move up">
        ↑
      </button>
      <button className="btn" onClick={() => actions?.onMove?.(favourite, 1)} aria-label="Move down">
        ↓
      </button>
      <button className="btn" onClick={() => actions?.onDelete?.(favourite)}>
        Delete
      </button>
      <button className="btn" onClick={() => actions?.onExport?.(favourite)}>
        Export .fav…
      </button>
    </li>
  );
}

/** The Favorites toolbar: sort order choices and the file import/export commands. */
function FavoritesToolbar({ actions }: { actions?: FavoritesPanelActions }) {
  return (
    <div className="favorites-toolbar">
      <button className="btn" onClick={() => actions?.onSort?.("device")}>
        Sort by Device
      </button>
      <button className="btn" onClick={() => actions?.onSort?.("category")}>
        Sort by Category
      </button>
      <button className="btn" onClick={() => actions?.onSort?.("name")}>
        Sort by Name
      </button>
      <button className="btn" onClick={() => actions?.onPaste?.()}>
        Paste
      </button>
      <button className="btn" onClick={() => actions?.onImport?.()}>
        Import…
      </button>
      <button className="btn" onClick={() => actions?.onExportAll?.()}>
        Export .json…
      </button>
      <button className="btn" onClick={() => actions?.onExportFolder?.()}>
        Export .fav files…
      </button>
    </div>
  );
}

/** Renders the Favorites list and its toolbar. */
export default function FavoritesPanel({ view, actions }: FavoritesPanelProps) {
  return (
    <div className="favorites-panel" aria-label="Favorites">
      <h3>Favorites{view.copied ? ` · copied: ${view.copied}` : ""}</h3>
      <FavoritesToolbar actions={actions} />
      {view.list.length === 0 ? (
        <p className="favorites-empty">No favorites yet.</p>
      ) : (
        <ul className="favorites-list">
          {view.list.map((favourite) => (
            <FavouriteRow key={`${favourite.number}-${favourite.name}`} favourite={favourite} actions={actions} />
          ))}
        </ul>
      )}
    </div>
  );
}
