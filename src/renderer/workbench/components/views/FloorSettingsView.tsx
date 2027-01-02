// Floor settings page: renders Floor-supplied groups and rows, changed-only filtering, read-only and unknown states,
// and one verified read-change-read control per writable row. Opening this view only reads.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { changedOnly } from "../../../../domain/backend/firmware/settingsReading";
import type { SettingsGroup } from "../../../../shared/types/floorSettings";
import { useWorkbenchRuntime } from "../../WorkbenchContext";
import { FloorSettingsService, floorSettingsView } from "../../services/FloorSettingsService";
import { FloorSettingsRecoveryHost, SettingsFileBar } from "./FloorSettingsRecoveryPanel";
import SettingsGroups from "./FloorSettingsGroups";

/** The header: read time, Changed only, Refresh and Close. */
function SettingsTitle({ reading }: { reading: ReturnType<typeof floorSettingsView.getSnapshot>["reading"] }) {
  return (
    <div>
      <h4>Floor settings</h4>
      <small>
        {reading?.status === "current"
          ? `Read from your Floor at ${reading.readAt}`
          : "No current Floor settings reading."}
      </small>
    </div>
  );
}

/** The header controls: Changed only, Refresh, and Close. */
function SettingsButtons({
  changed,
  setChanged,
  pending,
  refresh,
  onClose,
}: {
  changed: boolean;
  setChanged: (value: boolean) => void;
  pending: boolean;
  refresh: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <label>
        <input type="checkbox" checked={changed} onChange={(event) => setChanged(event.target.checked)} />
        Changed only
      </label>
      <button className="btn" disabled={pending} onClick={refresh}>
        Refresh
      </button>
      <button className="btn" onClick={onClose}>
        Close
      </button>
    </>
  );
}

/** The header row combines the read time and the three settings actions. */
function SettingsHeader({
  reading,
  changed,
  setChanged,
  pending,
  refresh,
  onClose,
}: {
  reading: ReturnType<typeof floorSettingsView.getSnapshot>["reading"];
  changed: boolean;
  setChanged: (value: boolean) => void;
  pending: boolean;
  refresh: () => void;
  onClose: () => void;
}) {
  return (
    <header className="settings-head">
      <SettingsTitle reading={reading} />
      <span className="sp" />
      <SettingsFileBar reading={reading} />
      <SettingsButtons
        changed={changed}
        setChanged={setChanged}
        pending={pending}
        refresh={refresh}
        onClose={onClose}
      />
    </header>
  );
}

/** The modal's content: status text plus groups only for a current reading. */
function SettingsBody({
  snapshot,
  groups,
  changed,
  setChanged,
  service,
  onClose,
}: {
  snapshot: ReturnType<typeof floorSettingsView.getSnapshot>;
  groups: readonly SettingsGroup[];
  changed: boolean;
  setChanged: (value: boolean) => void;
  service: FloorSettingsService;
  onClose: () => void;
}) {
  const { reading, outcome, pending } = snapshot;
  return (
    <>
      <SettingsHeader
        reading={reading}
        changed={changed}
        setChanged={setChanged}
        pending={pending !== null}
        refresh={() => service.load()}
        onClose={onClose}
      />
      <SettingsNotice reading={reading} changed={changed} pending={pending} />
      {reading?.status === "current" ? (
        <SettingsGroups groups={groups} outcome={outcome} service={service} pending={pending !== null} />
      ) : null}
    </>
  );
}

/** The modal shell around the settings content. */
function SettingsDialog(props: Parameters<typeof SettingsBody>[0]) {
  return createPortal(
    <div className="modal settings-modal" role="dialog" aria-modal="true" aria-label="Floor settings">
      <div className="guard settings-guard">
        <SettingsBody {...props} />
      </div>
    </div>,
    document.body,
  );
}

/** Explains why no rows are shown without presenting an older reading as current. */
function SettingsNotice({
  reading,
  changed,
  pending,
}: {
  reading: ReturnType<typeof floorSettingsView.getSnapshot>["reading"];
  changed: boolean;
  pending: "read" | "change" | null;
}) {
  if (pending === "read") return <p className="settings-note">Reading the Floor's settings…</p>;
  if (reading && reading.status !== "current")
    return <p className="settings-note">{reading.reason ?? "The Floor's settings could not be read."}</p>;
  if (reading?.status === "current" && reading.groups.length === 0)
    return (
      <p className="settings-note">
        {changed ? "No settings differ from their defaults." : "This reading has no rows."}
      </p>
    );
  if (reading?.status === "current")
    return (
      <p className="settings-note">
        Grey values can only be changed on the Floor. Each change is read, written once and read back.
      </p>
    );
  return null;
}

/** The settings page: a full-width modal over the Workbench with explicit refresh and close. */
export default function FloorSettingsView({ onClose }: { onClose: () => void }) {
  const { ask } = useWorkbenchRuntime();
  const service = useMemo(() => new FloorSettingsService({ ask }), [ask]);
  const snapshot = useSyncExternalStore(
    floorSettingsView.subscribe,
    floorSettingsView.getSnapshot,
    floorSettingsView.getSnapshot,
  );
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    service.load();
  }, [service]);
  const reading = snapshot.reading;
  const groups = changed && reading ? changedOnly(reading.groups) : (reading?.groups ?? []);
  return (
    <>
      <SettingsDialog
        snapshot={snapshot}
        groups={groups}
        changed={changed}
        setChanged={setChanged}
        service={service}
        onClose={onClose}
      />
      <FloorSettingsRecoveryHost reading={reading} service={service} />
    </>
  );
}
