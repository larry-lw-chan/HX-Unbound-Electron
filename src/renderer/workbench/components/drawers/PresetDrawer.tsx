// Renders the preset drawer with search, pinned presets, and preset loading.

import { useEffect, useRef, useState } from "react";

import type { PresetIdentity } from "../../../../shared/types/floorPlaces";
import { useOptionalWorkbenchRuntime, useOptionalWorkbenchStore } from "../../WorkbenchContext";
import RenameDialog from "../floor-parity/RenameDialog";
import SaveAsDialog from "../floor-parity/SaveAsDialog";
import type { WorkbenchActions } from "../../WorkbenchFacade";
import type { PresetDrawerModel, PresetDrawerRowModel } from "../../models";

const SEARCH =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>';

/** Implements the `Row` helper in the preset drawer module. */
function Row({
  row,
  onChoose,
  onMenu,
}: {
  row: PresetDrawerRowModel;
  onChoose: (index: number) => void;
  onMenu: (x: number, y: number, row: PresetDrawerRowModel) => void;
}) {
  return (
    <button
      className={"prow" + (row.current ? " cur" : "") + (row.blank ? " blank" : "") + (row.pinned ? " pinned" : "")}
      title={row.title}
      onClick={() => onChoose(row.index)}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(event.clientX, event.clientY, row);
      }}
    >
      <span className={"num" + (row.pinned ? " pinmark" : "")}>{row.number}</span>
      <span>{row.name}</span>
    </button>
  );
}

/** Implements the `PresetDrawer` helper in the preset drawer module. */
export default function PresetDrawer({ data, actions }: { data?: PresetDrawerModel; actions?: WorkbenchActions } = {}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const act = actions;
  const runtime = useOptionalWorkbenchRuntime();
  const preset = useOptionalWorkbenchStore((state) => state.server.state?.preset ?? null);
  const [menu, setMenu] = useState<{ x: number; y: number; row: PresetDrawerRowModel } | null>(null);
  const [saveAs, setSaveAs] = useState<PresetIdentity | null>(null);
  const [renaming, setRenaming] = useState<{
    what: "preset" | "setlist";
    setlist: number;
    number?: number;
    name: string;
    current: string;
  } | null>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!data || !data.center || !list) return;
    const row = list.querySelector<HTMLElement>(".cur:not(.pinned)");
    if (!row) return;
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    list.scrollTop = Math.max(0, top - (list.clientHeight - row.offsetHeight) / 2);
  }, [data && data.center]);
  if (!data) return null;
  /** Implements the `choose` operation. */
  const choose = (index: number): void => {
    act?.presetDrawerChoose(index);
  };
  /** Sends one places action for a row of the shown setlist and closes the menu. */
  const send = (value: Record<string, unknown>): void => {
    setMenu(null);
    runtime?.ask("places", value);
  };
  /** Opens the Save As dialog on the loaded preset, when there is one. */
  const openSaveAs = (): void => {
    if (!preset) return;
    setSaveAs({ setlist: preset.setlist, number: preset.number, name: preset.name ?? "", fingerprint: null });
  };
  /** Opens the stored-place menu for one preset row at the pointer. */
  const openMenu = (x: number, y: number, row: PresetDrawerRowModel): void => {
    setMenu({ x, y, row });
  };
  return (
    <>
      <h3>
        Presets
        <span>
          {data.headerSide}
          {data.canExpand ? (
            <button
              className="xb"
              title="The whole setlist on one screen"
              aria-label="The whole setlist on one screen"
              onClick={() => act?.presetDrawerExpand()}
              dangerouslySetInnerHTML={{ __html: data.expandIcon }}
            />
          ) : null}
          <button className="btn sm" title="Save the loaded preset to a chosen place" onClick={openSaveAs}>
            Save As…
          </button>
        </span>
      </h3>
      <label className="find">
        <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: SEARCH }} />
        <input
          type="search"
          placeholder="Search presets"
          aria-label="Search presets"
          value={data.query}
          onChange={(event) => act?.presetDrawerQuery(event.target.value)}
        />
      </label>
      <div
        className="slbar"
        style={data.setlistExists || data.strip ? { display: "grid", gap: 6, margin: "0 10px 8px" } : undefined}
      >
        {data.setlistExists ? (
          <select
            className="slpick"
            title="Show another setlist’s presets (nothing is loaded)"
            aria-label="Setlist"
            value={String(data.shownSetlist)}
            onChange={(event) => act?.presetDrawerLookAt(Number(event.target.value))}
          >
            {data.setlists.map((item) => (
              <option key={item.index} value={String(item.index)}>
                {item.label}
              </option>
            ))}
          </select>
        ) : null}
        {data.setlistExists && data.shownSetlist !== null ? (
          <button
            className="btn sm"
            title="Rename the setlist shown here"
            onClick={() => {
              const setlist = data.shownSetlist as number;
              const current = data.setlists.find((item) => item.index === setlist)?.label ?? data.shownName;
              setRenaming({ what: "setlist", setlist, name: current, current });
            }}
          >
            Rename setlist…
          </button>
        ) : null}
        {data.strip ? (
          <div className="elsewhere small">
            <span>
              You are looking at <b>{data.strip.lookedAtName}</b>. Still loaded: <b>{data.strip.loadedName}</b> in{" "}
              {data.strip.loadedSetlistName}.
            </span>
            <span className="sp" />
            <button className="btn sm" onClick={() => act?.presetDrawerLookAt(data.strip?.backIndex ?? 0)}>
              {data.strip.backLabel}
            </button>
          </div>
        ) : null}
      </div>
      <div className="prows" ref={listRef}>
        {data.pinnedRows.map((row) => (
          <Row key={"p" + row.index} row={row} onChoose={choose} onMenu={openMenu} />
        ))}
        {data.pinnedRows.length ? (
          <div
            className="grp"
            style={{
              padding: "8px 10px 4px",
              color: "var(--faint)",
              fontSize: 11,
              letterSpacing: ".04em",
              textTransform: "uppercase",
            }}
          >
            All presets
          </div>
        ) : null}
        {data.rows.map((row) => (
          <Row key={"r" + row.index} row={row} onChoose={choose} onMenu={openMenu} />
        ))}
        {data.readState !== "ok" ? (
          <div className="wait">
            {data.wait ? (
              <>
                HX Edit did not give {data.shownName}’s presets.{" "}
                <button onClick={() => act?.presetDrawerRetry(data.shownSetlist)}>Try again</button>
              </>
            ) : (
              <>Reading {data.shownName} from the Floor…</>
            )}
          </div>
        ) : data.emptyText ? (
          <div className="none">{data.emptyText}</div>
        ) : null}
      </div>
      <div className="dfoot">Click a preset to load it, as the list under the preset’s name does.</div>
      {menu && data.shownSetlist !== null ? (
        <>
          <div
            style={{ position: "fixed", inset: 0, zIndex: 39 }}
            onClick={() => setMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu(null);
            }}
          />
          <div
            className="pmenu"
            role="menu"
            style={{ position: "fixed", left: menu.x, top: menu.y, zIndex: 40, display: "grid", gap: 2 }}
          >
            {(
              [
                ["Copy", { what: "copy", from: [{ setlist: data.shownSetlist, number: menu.row.index }] }],
                [
                  "Paste here",
                  {
                    what: "paste",
                    from: [at(data.shownSetlist, menu.row.index)],
                    to: at(data.shownSetlist, menu.row.index),
                  },
                ],
                [
                  "Insert before",
                  {
                    what: "insert",
                    from: [at(data.shownSetlist, menu.row.index)],
                    at: at(data.shownSetlist, menu.row.index),
                    after: false,
                  },
                ],
                [
                  "Insert after",
                  {
                    what: "insert",
                    from: [at(data.shownSetlist, menu.row.index)],
                    at: at(data.shownSetlist, menu.row.index),
                    after: true,
                  },
                ],
                [
                  "Move before",
                  {
                    what: "move",
                    from: [at(data.shownSetlist, menu.row.index)],
                    at: at(data.shownSetlist, menu.row.index),
                    after: false,
                  },
                ],
                [
                  "Move after",
                  {
                    what: "move",
                    from: [at(data.shownSetlist, menu.row.index)],
                    at: at(data.shownSetlist, menu.row.index),
                    after: true,
                  },
                ],
              ] as const
            ).map(([label, value]) => (
              <button key={label} className="btn sm" role="menuitem" onClick={() => send({ ...value })}>
                {label}
              </button>
            ))}
            <button
              className="btn sm"
              role="menuitem"
              onClick={() => {
                setRenaming({
                  what: "preset",
                  setlist: data.shownSetlist ?? 0,
                  number: menu.row.index,
                  name: menu.row.name,
                  current: menu.row.name,
                });
                setMenu(null);
              }}
            >
              Rename…
            </button>
          </div>
        </>
      ) : null}
      {saveAs ? <SaveAsDialog seen={saveAs} setlists={data.setlists} onClose={() => setSaveAs(null)} /> : null}
      {renaming ? (
        <RenameDialog
          title={renaming.what === "setlist" ? "Rename setlist" : "Rename preset"}
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          onConfirm={(name) => {
            const target = renaming;
            setRenaming(null);
            if (target.what === "setlist") {
              runtime?.ask("places", { what: "renameSetlist", setlist: target.setlist, name });
              return;
            }
            runtime?.ask("places", {
              what: "rename",
              setlist: target.setlist,
              number: target.number,
              name,
              seen: {
                setlist: target.setlist,
                number: target.number ?? 0,
                name: target.current,
                fingerprint: null,
              },
            });
          }}
        />
      ) : null}
    </>
  );
}

/** Builds a place reference for a setlist slot. */
function at(setlist: number, number: number): { setlist: number; number: number } {
  return { setlist, number };
}
