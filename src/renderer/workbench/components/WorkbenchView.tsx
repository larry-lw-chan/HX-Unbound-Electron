// Switches the Workbench center pane between full, half, and empty views based on UI state.

import { traceRender } from "../../shared/dev/renderTrace";
import { Fragment } from "react";
import type { ReactNode } from "react";
import { useWorkbenchRuntime, useWorkbenchStore } from "../WorkbenchContext";
import FallbackImage from "../../shared/components/FallbackImage";
import PresetGridView from "./views/PresetGridView";
import FloorLookView from "./views/FloorLookView";
import LevelsView from "./views/LevelsView";
import LibraryView from "./views/LibraryView";
import Tone3000View from "./views/Tone3000View";
import BackupJobs from "./floor-parity/BackupJobs";
import RestorePreviewHost from "./floor-parity/RestorePreviewHost";
import PlaceNotice from "./floor-parity/PlaceNotice";
import UpdateDialog from "./floor-parity/UpdateDialog";
import FileReportNotice from "./floor-parity/FileReportNotice";
import LiveLookChip from "./floor-parity/LiveLookChip";
import type { ToneStatus } from "../view-models";

const boot =
  typeof window !== "undefined" ? window.__HX_BOOT__ || { demo: false, live: false } : { demo: false, live: false };

/** Implements the `Waiting` helper in the workbench view module. */
function Waiting({ children }: { children?: ReactNode }) {
  return <div className="waiting">{children}</div>;
}

/** Returns the workbench view. */
export default function WorkbenchView() {
  traceRender("WorkbenchView");
  const { actions, ask, confirm, store } = useWorkbenchRuntime();
  const header = useWorkbenchStore((state) => state.viewHeader);
  const full = useWorkbenchStore((state) => state.view?.full) || "";
  const presetGrid = useWorkbenchStore((state) => state.presetGrid);
  const lookView = useWorkbenchStore((state) => state.lookView);
  const levelsView = useWorkbenchStore((state) => state.levelsView);
  const libraryView = useWorkbenchStore((state) => state.libraryView);
  const toneView = useWorkbenchStore((state) => state.toneView);
  const mini = useWorkbenchStore((state) => state.mini);
  const tone = useWorkbenchStore((state) => state.server.tone);
  const updates = useWorkbenchStore((state) => state.server.updates ?? null);
  const fileReport = useWorkbenchStore((state) => state.server.fileReport ?? null);
  const liveLook = useWorkbenchStore((state) => state.server.liveLook ?? null);
  const act = actions;
  let view: ReactNode = null;
  if (full === "presets") {
    view = presetGrid ? <PresetGridView grid={presetGrid} actions={act} /> : <Waiting>Reading the presets…</Waiting>;
  } else if (full === "look") {
    view = lookView ? <FloorLookView data={lookView} actions={act} /> : <Waiting>Reading the looks…</Waiting>;
  } else if (full === "level") {
    view = levelsView ? <LevelsView data={levelsView} actions={act} /> : <Waiting>Opening Levels…</Waiting>;
  } else if (full === "library") {
    view = libraryView ? (
      <LibraryView data={libraryView} actions={act} ask={ask} confirm={confirm} />
    ) : (
      <Waiting>Reading the library…</Waiting>
    );
  } else if (full === "tone")
    view = (
      <Tone3000View
        tone={(tone || {}) as ToneStatus}
        ask={ask}
        demo={!!boot.demo}
        actions={act}
        onOpenLibrary={() => act.setView("open", "library")}
        tray={toneView}
      />
    );
  return (
    <section className="vw" id="vw" hidden={!header}>
      <header className="vhead" id="vhead">
        {header ? (
          <>
            <h2>{header.title}</h2>
            <span className="sub">{header.sub}</span>
            <span className="sp" />
            <div className="mini">
              {(mini || []).map((row) => (
                <Fragment key={row.dsp}>
                  <small>Path {row.dsp + 1}</small>
                  {row.blocks.map((block) => (
                    <button
                      key={block.block.id}
                      className={(block.enabled ? "" : "off") + (block.on ? " on" : "") + (block.tgt ? " tgt" : "")}
                      style={{ "--c": block.tint.join(" ") } as React.CSSProperties}
                      title={
                        block.name +
                        (block.tgt ? " (the preview plays on this block)" : "") +
                        ": back to the chain with this block"
                      }
                      onClick={() => act.miniSelect(block.block)}
                    >
                      <FallbackImage urls={block.pictures} small alt="" />
                    </button>
                  ))}
                </Fragment>
              ))}
            </div>
            {header.canShrink ? (
              <button className="btn" onClick={() => act.setView("shrink")}>
                <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: header.shrinkIcon }} />
                {header.shrinkWords}
              </button>
            ) : null}
            <button className="btn" onClick={() => act.setView("back")} title="Back to the chain (Esc)">
              <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: header.backIcon }} />
              Back to the chain
            </button>
          </>
        ) : null}
      </header>
      <BackupJobs />
      <RestorePreviewHost />
      <PlaceNotice />
      <LiveLookChip look={liveLook} />
      {updates ? <UpdateDialog result={updates} onOpenPage={(url) => ask("updates", { what: "open", url })} /> : null}
      {fileReport ? (
        <FileReportNotice
          report={fileReport}
          onDismiss={() => store.getState().applyServerMessage({ type: "fileReport", report: null })}
        />
      ) : null}
      <div className="vbody" id="vbody">
        {view}
      </div>
    </section>
  );
}
