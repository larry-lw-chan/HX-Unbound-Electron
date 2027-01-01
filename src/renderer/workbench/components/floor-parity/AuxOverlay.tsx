// Aux overlay: hosts the Command Center, Global EQ and Favorites views over the Workbench and sends
// their actions through the page's ask. The open panel is a slice of the workbench overlay store.

import type { Favourite, FavouritesView } from "../../../../shared/types/floorAux";
import { useWorkbenchRuntime, useWorkbenchStore } from "../../WorkbenchContext";
import CommandCenterView from "./CommandCenterView";
import FavoritesPanel from "./FavoritesPanel";
import GlobalEqView from "./GlobalEqView";

type Ask = (name: string, value?: unknown) => void;

/** Sends a Command Center action. */
function commandCenterAsk(ask: Ask) {
  return {
    onEdit: (field: "type" | "value" | "label" | "colour", source: number, value: unknown) =>
      ask("commandCenter", { what: field, source, value }),
    onCopy: (source: number) => ask("commandCenter", { what: "copy", source }),
    onPaste: (source: number) => ask("commandCenter", { what: "paste", source }),
    onCopyAll: () => ask("commandCenter", { what: "copyAll" }),
    onPasteAll: () => ask("commandCenter", { what: "pasteAll" }),
    onClearAll: () => ask("commandCenter", { what: "clearAll" }),
    onUndo: () => ask("commandCenter", { what: "undo" }),
    onRedo: () => ask("commandCenter", { what: "redo" }),
    onSave: () => ask("commandCenter", { what: "save" }),
  };
}

/** Sends a Global EQ action. */
function globalEqAsk(ask: Ask) {
  return {
    onOn: (value: boolean) => ask("geq", { what: "on", value }),
    onMidGain: (value: number) => ask("geq", { what: "midGain", value }),
    onBand: (band: number, value: number) => ask("geq", { what: "value", band, value }),
    onUndo: () => ask("geq", { what: "undo" }),
    onRedo: () => ask("geq", { what: "redo" }),
    onSave: () => ask("geq", { what: "save" }),
  };
}

/** Sends a Favorites action. */
function favouritesAsk(ask: Ask, view: FavouritesView) {
  const target = (favourite: Favourite) => ({ number: favourite.number, name: favourite.name });
  return {
    onUse: (favourite: Favourite) => ask("favourites", { what: "use", ...target(favourite) }),
    onCopy: (favourite: Favourite) => ask("favourites", { what: "copy", ...target(favourite) }),
    onDelete: (favourite: Favourite) => ask("favourites", { what: "delete", ...target(favourite) }),
    onRename: (favourite: Favourite, name: string) =>
      ask("favourites", { what: "rename", ...target(favourite), new: name }),
    onMove: (favourite: Favourite, by: -1 | 1) => ask("favourites", { what: "move", ...target(favourite), by }),
    onSort: (by: "device" | "category" | "name") => ask("favourites", { what: "sort", by }),
    onPaste: () => ask("favourites", { what: "paste" }),
    onExport: (favourite: Favourite) => ask("choose", { kind: "exportFavourite", favourite }),
    onExportAll: () => ask("choose", { kind: "exportFavourites", favourites: view.list }),
    onExportFolder: () => ask("choose", { kind: "favExport", favourites: view.list }),
    onImport: () => ask("choose", { kind: "importFavourites" }),
  };
}

/** Renders the open auxiliary panel with its actions wired to ask. */
export default function AuxOverlay() {
  const { ask } = useWorkbenchRuntime();
  const panel = useWorkbenchStore((state) => state.auxPanel);
  const close = useWorkbenchStore((state) => state.setAuxPanel);
  const commandCenter = useWorkbenchStore((state) => state.server.commandCenter ?? null);
  const geq = useWorkbenchStore((state) => state.server.geq ?? null);
  const favourites = useWorkbenchStore((state) => state.server.favourites ?? null);
  if (!panel) return null;
  return (
    <div className="aux-overlay" role="dialog" aria-label="Auxiliary panel">
      <button className="btn aux-close" onClick={() => close(null)}>
        Close
      </button>
      {panel === "commandCenter" && commandCenter ? (
        <CommandCenterView view={commandCenter} actions={commandCenterAsk(ask)} />
      ) : null}
      {panel === "globalEq" && geq ? <GlobalEqView state={geq} actions={globalEqAsk(ask)} /> : null}
      {panel === "favorites" && favourites ? (
        <FavoritesPanel view={favourites} actions={favouritesAsk(ask, favourites)} />
      ) : null}
    </div>
  );
}
