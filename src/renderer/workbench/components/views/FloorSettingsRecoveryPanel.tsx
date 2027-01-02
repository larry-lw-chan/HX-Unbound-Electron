// Settings recovery UI host: backup/restore buttons, the one startup recovery check and the reviewed apply action.
// File selection and validation remain in Main; the view model owns only the ticks and results.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RestorePlan, SettingsReading } from "../../../../shared/types/floorSettings";
import type { FloorSettingsService } from "../../services/FloorSettingsService";
import { floorSettingsRecoveryView, requestSettingsFile } from "../../services/FloorSettingsRecoveryService";
import FloorSettingsRecoveryDialog from "./FloorSettingsRecoveryDialog";

/** Backup, restore and recovery-check buttons; file selection and validation stay in Main. */
export function SettingsFileBar({ reading }: { reading: SettingsReading | null }) {
  const [message, setMessage] = useState("");
  const checked = useRef("");
  useEffect(() => {
    if (!reading || reading.status !== "current") return;
    const key = reading.connectionId + ":" + reading.readAt;
    if (checked.current === key) return;
    checked.current = key;
    void requestSettingsFile({ do: "recovery", reading }).then((result) => {
      if (result.ok && result.plan) floorSettingsRecoveryView.showReset(result.plan);
    });
  }, [reading]);
  if (!reading || reading.status !== "current") return null;
  /** Exports the current reading after Main's save dialog. */
  const backup = async (): Promise<void> => {
    const result = await requestSettingsFile({ do: "backup", reading });
    setMessage(result.ok ? "Settings backup written." : result.reason);
  };
  /** Asks Main for a reviewed plan from the player's chosen backup. */
  const restore = async (): Promise<void> => {
    const result = await requestSettingsFile({ do: "restore", reading });
    if (!result.ok) setMessage(result.reason);
    else if (result.backup && result.plan) floorSettingsRecoveryView.showBackup(result.backup, reading);
  };
  return (
    <div className="btnrow settings-files">
      <button className="btn" onClick={() => void backup()}>
        Back up Unbound…
      </button>
      <button className="btn" onClick={() => void restore()}>
        Restore Unbound…
      </button>
      {message ? <span className="settings-note">{message}</span> : null}
    </div>
  );
}

/** Sends one verified read-change-read operation per explicitly chosen recovery row. */
function applyRecoveryPlan(plan: RestorePlan, reading: SettingsReading, service: FloorSettingsService): void {
  for (const item of plan.toWrite) {
    const row = reading.groups.flatMap((group) => group.rows).find((entry) => entry.identifier === item.identifier);
    if (row) service.change(row, item.value);
  }
}

/** Subscribes the reviewed recovery dialog and applies only its chosen rows through the normal settings worker. */
export function FloorSettingsRecoveryHost({
  reading,
  service,
}: {
  reading: SettingsReading | null;
  service: FloorSettingsService;
}) {
  const snapshot = useSyncExternalStore(
    floorSettingsRecoveryView.subscribe,
    floorSettingsRecoveryView.getSnapshot,
    floorSettingsRecoveryView.getSnapshot,
  );
  /** Applies the reviewed ticks as ordinary verified row changes, then closes the dialog. */
  const confirm = (): void => {
    const plan = floorSettingsRecoveryView.chosenPlan();
    if (plan && reading) applyRecoveryPlan(plan, reading, service);
    floorSettingsRecoveryView.close();
  };
  return (
    <FloorSettingsRecoveryDialog
      snapshot={snapshot}
      onToggle={(identifier) => floorSettingsRecoveryView.toggle(identifier)}
      onConfirm={confirm}
      onClose={() => floorSettingsRecoveryView.close()}
    />
  );
}
