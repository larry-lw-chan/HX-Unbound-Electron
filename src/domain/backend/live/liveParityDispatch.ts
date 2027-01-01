// Runtime-validated routing for the standalone parity actions: stored places, whole-Floor backup and
// preset files. The session host supplies the port that reaches the Main-process services; nothing
// reaches that port until the shared validators accept the value the renderer sent.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isBackupRequest, isPlacesRequest, isPresetFileRequest } from "../floorplaces/validateActions";

/** The session host the parity group needs: its notice helper and the optional parity port. */
export interface ParityHost {
  notice(text: string): ServerMessage[];
  parity?: LiveParityPort;
  ports?: { parity?: LiveParityPort };
}

/** Receives a value that already passed its runtime validator and returns the messages to send. */
export interface LiveParityPort {
  handle(name: string, value: unknown): ServerMessage[] | Promise<ServerMessage[]> | undefined;
}

/** Validators for the parity families whose value shapes are pinned by contracts/actions.md. */
const VALIDATED: Record<string, (value: unknown) => boolean> = {
  places: isPlacesRequest,
  backup: isBackupRequest,
  files: isPresetFileRequest,
};

/** The reason a refused value is named with, so the player knows which request was not read. */
const REFUSALS: Record<string, string> = {
  places: "That stored-preset request could not be read.",
  backup: "That backup request could not be read.",
  files: "That file request could not be read.",
};

/** Returns the port the host injected, whether it came from the live ports or the demo options. */
function portOf(host: ParityHost): LiveParityPort | undefined {
  return host.parity ?? host.ports?.parity;
}

/** Routes one parity action after runtime validation, or returns undefined for another family's action. */
export function liveParityAction(
  host: ParityHost,
  name: string,
  value: unknown,
): ServerMessage[] | Promise<ServerMessage[]> | undefined {
  const check = VALIDATED[name];
  if (!check) return undefined;
  if (!check(value)) return host.notice(REFUSALS[name] ?? "That request could not be read.");
  const port = portOf(host);
  if (!port) return host.notice("That action is not available in this session yet.");
  return port.handle(name, value) ?? host.notice("That action is not handled in this session yet.");
}
