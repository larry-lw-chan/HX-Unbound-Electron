// Deferred live operations and typed ports: library/Levels, TONE3000, assignments, Floor look and captures.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { toneMessage } from "../session/messages";
import type { TonePort } from "../session/types";
import { putCaptureAction } from "./liveBlockActions";
import type { LiveHost, LivePresetState } from "./liveTypes";

/** Attaches the slot state. */
export function attachSlotState(host: LiveHost, state: LivePresetState): void {
  try {
    const fields = host.ports.library?.stateFields?.();
    if (fields) Object.assign(state, fields);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    host.trace?.(`floor live: could not read the User IR slot state (${detail})`);
  }
}

/** Implements the `portAction` helper in the live port actions module. */
export function portAction(
  host: LiveHost,
  name: string,
  value: unknown,
): ServerMessage[] | Promise<ServerMessage[]> | undefined {
  const library = libraryAction(host, name, value);
  if (library) return library;
  if (name === "tone") return toneRequest(host, value);
  if (name === "tray") {
    return (
      host.ports.tray?.handle(value) ?? host.notice("The TONE3000 tray is not available in this live session yet.")
    );
  }
  if (name === "capture" || name === "ir") return captureRequest(host, name, value);
  if (name === "assign") {
    return (
      host.ports.assignments?.handle(value) ?? host.notice("Assignments are not available in the live session yet.")
    );
  }
  if (name === "floor") {
    return (
      host.ports.floor?.handle(value) ?? host.notice("Floor art packs are not available in this live session yet.")
    );
  }
  if (name === "lookSave") {
    return (
      host.ports.floor?.saveLook(value) ??
      host.notice("Saving the Floor look is not available in this live session yet.")
    );
  }
  return undefined;
}

/** Implements the `libraryAction` helper in the live port actions module. */
function libraryAction(
  host: LiveHost,
  name: string,
  value: unknown,
): ServerMessage[] | Promise<ServerMessage[]> | undefined {
  if (name !== "levels" && name !== "library" && name !== "clear" && name !== "prefs") return undefined;
  if (host.ports.library) return host.ports.library.handle(name, value);
  return host.notice(
    name === "levels"
      ? "Levels is not available in this session."
      : "The live library is not available in this session yet.",
  );
}

/** Implements the `toneRequest` helper in the live port actions module. */
function toneRequest(host: LiveHost, value: unknown): ServerMessage[] | Promise<ServerMessage[]> {
  const tone: TonePort | undefined = host.ports.tone ?? host.tonePort;
  if (!tone) return host.notice("TONE3000 is not available in this live session yet.");
  const doing = isRecord(value) ? value.do : undefined;
  if (doing === "choose") return tone.choose();
  if (doing === "cancel") return tone.cancel();
  if (doing === "pick" && tone.pick) {
    const toneId = isRecord(value) ? value.toneId : undefined;
    if (typeof toneId !== "number" || !Number.isInteger(toneId) || toneId <= 0)
      return host.notice("A TONE3000 tone id is needed.");
    return tone.pick(toneId);
  }
  return [toneMessage(tone.status)];
}

/** Implements the `captureRequest` helper in the live port actions module. */
function captureRequest(host: LiveHost, name: "capture" | "ir", value: unknown): ServerMessage[] {
  const block = host.findBlock(value);
  if (!block) return host.notice("The block is not in the unit’s preset.");
  const slot = isRecord(value) ? value.slot : undefined;
  return putCaptureAction(host, block, slot, name === "capture" ? "HD2_AmpNAMLite" : undefined);
}
