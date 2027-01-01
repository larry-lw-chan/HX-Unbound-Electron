// Renders the snapshot bar and its transport controls.

import { traceRender } from "../../../shared/dev/renderTrace";
import { useEffect, useRef, useState } from "react";
import { workbenchNameTyped } from "../../../../domain/workbench/index";
import { useWorkbenchRuntime, useWorkbenchStore } from "../../WorkbenchContext";

const SNAPSHOT_COLOURS: readonly string[] = [
  "Automatic",
  "Colour 1",
  "Colour 2",
  "Colour 3",
  "Colour 4",
  "Colour 5",
  "Colour 6",
  "Colour 7",
  "Colour 8",
  "Colour 9",
  "Colour 10",
  "Colour 11",
];

const PEN =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3-8 8H2.5v-3z"/><path d="M9 4l3 3"/></svg>';

/** Implements the `SnapshotBar` helper in the snapshot bar module. */
export default function SnapshotBar() {
  traceRender("SnapshotBar");
  const { actions, ask } = useWorkbenchRuntime();
  const data = useWorkbenchStore((state) => state.snapshots);
  const rename = useWorkbenchStore((state) => state.snapshotRename);
  const [value, setValue] = useState(rename ? rename.value : "");
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!rename) return;
    setValue(rename.value);
    requestAnimationFrame(() => {
      if (!inputRef.current) return;
      inputRef.current.focus();
      inputRef.current.select();
    });
  }, [rename && rename.index]);

  if (!data) return <div className="snaps" id="snaps" hidden />;
  const act = actions;
  const active = data.items.find((item) => item.on);
  /** Implements the `cancel` operation. */
  const cancel = () => act.cancelSnapshotRename();
  /** Implements the `finish` helper in the snapshot bar module. */
  const finish = () => act.finishSnapshotRename(value);
  return (
    <div className="snaps" id="snaps" hidden={data.hidden}>
      {(data.items || []).map((item) => {
        const renaming = !!rename && rename.index === item.index;
        return (
          <button
            key={item.index}
            data-index={item.index}
            className={(item.on ? "on " : "") + (renaming ? "naming" : "")}
            title={
              renaming
                ? undefined
                : "Snapshot " + (item.index + 1) + (item.name ? ": " + item.name : "") + " (double-click to rename)"
            }
            onClick={() => {
              if (!renaming && !rename) act.snapshot(item.index);
            }}
            onDoubleClick={() => {
              if (!rename) act.beginSnapshotRename(item.index);
            }}
          >
            {renaming && rename ? (
              <>
                <b className="num">{item.index + 1}</b>
                <input
                  ref={inputRef}
                  value={value}
                  maxLength={rename.limit}
                  spellCheck={false}
                  aria-label={"Snapshot " + (item.index + 1) + " name"}
                  onChange={(event) => setValue(workbenchNameTyped(event.target.value, rename.limit))}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === "Enter") {
                      event.preventDefault();
                      finish();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      cancel();
                    }
                  }}
                  onBlur={cancel}
                  onClick={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => event.stopPropagation()}
                />
                <em>
                  {[...value].length}/{rename.limit}
                </em>
              </>
            ) : (
              <>
                <b className="num">{item.index + 1}</b>
                <span>{item.name}</span>
                <i
                  className="pen"
                  title="Rename this snapshot"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!rename) act.beginSnapshotRename(item.index);
                  }}
                  dangerouslySetInnerHTML={{ __html: PEN }}
                />
              </>
            )}
          </button>
        );
      })}
      {!rename && active ? (
        <>
          <button
            className="grp"
            title="Copy this snapshot"
            onClick={() => ask("edit", { what: "copySnapshot", snapshot: active.index })}
          >
            Copy
          </button>
          <button
            className="grp"
            title="Paste onto this snapshot"
            onClick={() => ask("edit", { what: "pasteSnapshot", snapshot: active.index })}
          >
            Paste
          </button>
          <select
            className="grp snap-colour"
            aria-label="Snapshot colour"
            title="Colour of this snapshot"
            value={active.colour ?? 0}
            onChange={(event) =>
              ask("edit", { what: "colourSnapshot", snapshot: active.index, colour: Number(event.target.value) })
            }
          >
            {SNAPSHOT_COLOURS.map((name, colour) => (
              <option key={colour} value={colour}>
                {name}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {data.more && !rename ? (
        <button className="grp" title={data.otherTitle} onClick={() => act.snapGroup(data.group ? 0 : 1)}>
          <b>{data.otherLabel}</b>
        </button>
      ) : null}
    </div>
  );
}
