// The library view's selected capture detail: hero, facts, kind/instrument picks, Floor actions, versions and foot.

import FallbackImage from "../../../../shared/components/FallbackImage";
import type { CSSProperties } from "react";
import { useSyncExternalStore } from "react";
import type { WorkbenchActions } from "../../../WorkbenchFacade";
import type {
  LibraryAsk,
  LibraryCaptureRow,
  LibraryConfirm,
  LibraryDialogState,
  LibraryResolvedModel,
  LibraryVersionsData,
} from "./libraryTypes";
import { dateOf, deleteCaptureMessage, fromWords, lightWords, pictureUrls } from "./libraryModel";
import LibraryFloorActions from "./LibraryFloorActions";
import LibraryVersions from "./LibraryVersions";
import AmpNumberDetail from "./AmpNumberDetail";
import { ampOfCapture } from "../../../services/AmpNumberView";
import { firmwareOperationView } from "../../../services/FirmwareOperationService";
import { captureStorageAction, defaultCaptureKind } from "../../../services/CaptureLibraryModels";

/** Implements the `CaptureGearSelect` helper in the library capture detail module. */
function CaptureGearSelect({
  row,
  library,
  act,
}: {
  row: LibraryCaptureRow;
  library: LibraryResolvedModel["library"];
  act: Partial<WorkbenchActions>;
}) {
  return (
    <select
      value={row.gear}
      onChange={(event) => act.libAsk?.("library", { do: "gear", id: row.id, value: event.target.value })}
    >
      {!library.gears[row.gear] ? <option value="">Unsorted</option> : null}
      {Object.entries(library.gears || {}).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}

/** Implements the `CaptureInstrumentSelect` helper in the library capture detail module. */
function CaptureInstrumentSelect({
  row,
  library,
  act,
}: {
  row: LibraryCaptureRow;
  library: LibraryResolvedModel["library"];
  act: Partial<WorkbenchActions>;
}) {
  return (
    <select
      value={row.instrumentChosen ? row.instrument : ""}
      onChange={(event) => act.libAsk?.("library", { do: "instrument", id: row.id, value: event.target.value })}
    >
      <option value="">Automatic ({(library.instruments || {})[row.instrument] || row.instrument})</option>
      {Object.entries(library.instruments || {}).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}

/** Implements the `CaptureKindSelects` helper in the library capture detail module. */
function CaptureKindSelects({
  row,
  library,
  act,
}: {
  row: LibraryCaptureRow;
  library: LibraryResolvedModel["library"];
  act: Partial<WorkbenchActions>;
}) {
  return (
    <>
      <CaptureGearSelect row={row} library={library} act={act} />
      <CaptureInstrumentSelect row={row} library={library} act={act} />
    </>
  );
}

/** Implements the `CaptureFrom` helper in the library capture detail module. */
function CaptureFrom({ source, row, act }: { source: string; row: LibraryCaptureRow; act: Partial<WorkbenchActions> }) {
  return (
    <dd>
      {source === "tone3000" ? (
        <>
          TONE3000 ·{" "}
          <button className="linkish" onClick={() => act.libAsk?.("library", { do: "openSource", id: row.id })}>
            open its page
          </button>
        </>
      ) : source === "file" ? (
        "A file on this PC"
      ) : source ? (
        row.source
      ) : (
        "—"
      )}
    </dd>
  );
}

/** Implements the `CaptureFloorPlace` helper in the library capture detail module. */
function CaptureFloorPlace({ row }: { row: LibraryCaptureRow }) {
  const capability = useSyncExternalStore(
    firmwareOperationView.subscribe,
    firmwareOperationView.capabilitySnapshot,
    firmwareOperationView.capabilitySnapshot,
  );
  const storage = captureStorageAction(capability, defaultCaptureKind(row.defaultVersion || "original"));
  const store = capability.status === "current" && storage.target === "store";
  const placeWord = store ? "Store number" : "Slot";
  return (
    <dd>
      {(row.irSlots || []).length ? (
        <>
          <b style={{ fontWeight: 600 }}>
            {((row.irSlots || []).length > 1 ? placeWord + "s " : placeWord + " ") + row.irSlots.join(", ")}
          </b>
          {row.slotState && row.slotState !== "verified" ? (
            <span className="note2"> (being checked)</span>
          ) : (row.rememberedSlots || []).length ? (
            <span className="note2"> (remembered; read again before use)</span>
          ) : null}
        </>
      ) : (
        <span className="note2">
          {capability.status === "current" && !storage.available ? (storage.reason || "") + " " : ""}
          {(row.pendingSlots || []).length
            ? "Going to " + placeWord.toLowerCase() + " " + row.pendingSlots.join(", ") + "…"
            : "Not on the Floor yet"}
        </span>
      )}
    </dd>
  );
}

/** Implements the `captureVersionsData` helper in the library capture detail module. */
function captureVersionsData(model: LibraryResolvedModel): LibraryVersionsData {
  const fs = model.floorStatus || {};
  return {
    ...model,
    toolsRunning: !!(fs.tools && fs.tools.running),
    toolsText: fs.tools && fs.tools.text,
    toolsError: fs.tools && fs.tools.error,
    toolsCancelled: fs.tools && fs.tools.cancelled,
    toolsBusy: !!(fs.tools && fs.tools.running),
    optimize: fs.optimize,
    optimizeRunning: !!(fs.optimize && fs.optimize.running),
    lightRunning: !!(fs.light && fs.light.running),
    lightText: lightWords(fs.light),
  };
}

/** Implements the `CaptureDetailHero` helper in the library capture detail module. */
function CaptureDetailHero({
  row,
  model,
  act,
}: {
  row: LibraryCaptureRow;
  model: LibraryResolvedModel;
  act: Partial<WorkbenchActions>;
}) {
  const { library, catalog } = model;
  const heroStyle: CSSProperties =
    catalog.scenes && catalog.scenes.studio
      ? { backgroundImage: 'url("' + (catalog.scenes.studio.small ? catalog.scenes.studio.small.picture : "") + '")' }
      : {};
  return (
    <div className="hero" style={heroStyle}>
      <FallbackImage urls={pictureUrls(library, catalog, row.icon)} alt="" />
      <button className="btn" onClick={() => act.libPicture?.(row)}>
        Change picture…
      </button>
    </div>
  );
}

/** Implements the `CaptureDetailFacts` helper in the library capture detail module. */
function CaptureDetailFacts({
  row,
  model,
  source,
  act,
}: {
  row: LibraryCaptureRow;
  model: LibraryResolvedModel;
  source: string;
  act: Partial<WorkbenchActions>;
}) {
  const { library, demo } = model;
  return (
    <dl className="kv2">
      <dt>Kind</dt>
      <dd style={{ display: "grid", gap: 6 }}>
        <CaptureKindSelects row={row} library={library} act={act} />
      </dd>
      <dt>From</dt>
      <CaptureFrom source={source} row={row} act={act} />
      <dt>{demo ? "In this demo" : "On the Floor"}</dt>
      <CaptureFloorPlace row={row} />
    </dl>
  );
}

/** Implements the `CaptureDetailBody` helper in the library capture detail module. */
function CaptureDetailBody({
  row,
  model,
  source,
  act,
  openDialog,
}: {
  row: LibraryCaptureRow;
  model: LibraryResolvedModel;
  source: string;
  act: Partial<WorkbenchActions>;
  openDialog: (dialog: LibraryDialogState) => void;
}) {
  const amp = ampOfCapture(model.state.amps, row.id);
  return (
    <div className="body">
      <h3>
        {row.name}
        <span>{row.added ? "added " + dateOf(row.added) : ""}</span>
      </h3>
      <CaptureDetailFacts row={row} model={model} source={source} act={act} />
      <LibraryFloorActions row={row} data={model} act={act} openDialog={openDialog} />
      <LibraryVersions row={row} data={captureVersionsData(model)} act={act} openDialog={openDialog} />
      {amp ? (
        <AmpNumberDetail
          amp={amp}
          amps={model.state.amps ?? []}
          name={row.name}
          onSend={(number, versions) => act.libAsk?.("library", { do: "ampSend", id: row.id, number, versions })}
          onTakeOff={() => act.libAsk?.("library", { do: "ampTakeOff", id: row.id, number: amp.number })}
        />
      ) : null}
    </div>
  );
}

/** Implements the `CaptureDetailFoot` helper in the library capture detail module. */
function CaptureDetailFoot({
  row,
  send,
  askConfirm,
  act,
}: {
  row: LibraryCaptureRow;
  send: LibraryAsk;
  askConfirm: LibraryConfirm;
  act: Partial<WorkbenchActions>;
}) {
  return (
    <div className="foot">
      <span className="sp" />
      <button
        className="btn"
        title="Copy the capture’s .nam file to a folder of your choice"
        onClick={() => send("choose", { kind: "export", id: row.id })}
      >
        Export…
      </button>
      <button
        className="btn danger"
        title="Delete it from the library on this PC. The Floor keeps what it has: its slot is not cleared."
        onClick={async () => {
          if (await askConfirm(deleteCaptureMessage(row), "Delete"))
            act.libAsk?.("library", { do: "remove", id: row.id });
        }}
      >
        Delete from this PC…
      </button>
    </div>
  );
}

/** Implements the `CaptureDetail` helper in the library capture detail module. */
export default function CaptureDetail({
  row,
  model,
  send,
  askConfirm,
  act,
  openDialog,
}: {
  row: LibraryCaptureRow;
  model: LibraryResolvedModel;
  send: LibraryAsk;
  askConfirm: LibraryConfirm;
  act: Partial<WorkbenchActions>;
  openDialog: (dialog: LibraryDialogState) => void;
}) {
  const source = fromWords(row);
  return (
    <>
      <CaptureDetailHero row={row} model={model} act={act} />
      <CaptureDetailBody row={row} model={model} source={source} act={act} openDialog={openDialog} />
      <CaptureDetailFoot row={row} send={send} askConfirm={askConfirm} act={act} />
    </>
  );
}
