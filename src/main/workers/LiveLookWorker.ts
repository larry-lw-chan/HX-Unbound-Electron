// Worker-side live-look bridge: builds the LiveLookService over the pinned floor_look.py tool,
// gates enabling on the session's reported bridge/live-look capabilities, and routes the liveLook
// ask's enable, change and close requests.

import { join } from "node:path";

import type { ServerMessage } from "../../shared/protocol/messages";
import type { LiveSessionService } from "../../domain/backend/live";
import type { LiveWorkerOpenOptions } from "../../domain/backend/live/liveWorkerProtocol";
import { paritySupport } from "../../domain/backend/firmware/capabilities";
import type { LookContent } from "../../domain/backend/floorlook/liveLookState";
import { capabilitiesForEditor } from "../services/floor/FirmwareBlockService";
import { FloorLiveSession } from "../services/floor/FloorLiveSession";
import { floorReadiness, floorToolScript } from "../services/floor/FloorReadiness";
import { LinkBridgeHost } from "../services/floor/LinkBridgeHost";
import { LiveLookService } from "../services/floor/LiveLookService";
import { floorToolRoots, runtimeOf, toEnv } from "./LiveWorkerSupport";

/** The worker's live-look service and the ask handler that drives it. */
export interface LiveLookWorker {
  service: LiveLookService;
  handle(value: unknown): ServerMessage[];
}

/** Resolves the Python runtime and the pinned floor_look.py script for the persistent live worker. */
function liveLookLaunch(options: LiveWorkerOpenOptions, settings: Record<string, unknown>, floorArt: boolean) {
  const runtime = runtimeOf(options);
  const readiness = floorReadiness({
    settings: settings as never,
    env: toEnv(options.env),
    floorArt,
    toolRoots: floorToolRoots(options),
    python: runtime !== null,
    usb: true,
  });
  return { runtime, script: floorToolScript(readiness) };
}

/** Builds the live-look service for a live session and the worker options that ran it. */
export function createLiveLookWorker(
  session: LiveSessionService,
  options: LiveWorkerOpenOptions,
  settings: Record<string, unknown>,
  dataFolder: string,
  floorArt: boolean,
  emit: (message: ServerMessage) => void,
): LiveLookWorker {
  const launch = liveLookLaunch(options, settings, floorArt);
  const host = new LinkBridgeHost();
  const service = new LiveLookService({
    host,
    folder: join(dataFolder, "live-look"),
    emit,
    /** Opens the one persistent floor_look.py session when the stack starts it. */
    createSession: (handlers) => {
      if (launch.runtime === null || launch.script === null) {
        return { running: false, start: () => false, send: () => false, stop: () => undefined };
      }
      return new FloorLiveSession({
        command: launch.runtime.command,
        script: launch.script,
        env: toEnv(options.env),
        onEvent: handlers.onEvent,
        onExit: handlers.onExit,
      });
    },
  });
  const capabilities = liveLookCapabilities(session);
  return {
    service,
    /** Routes one liveLook ask to enable, change or close the service. */
    handle: (value) => (routeLiveLook(service, capabilities, value), []),
  };
}

/** Routes one liveLook ask value to the published service. */
function routeLiveLook(
  service: LiveLookService,
  capabilities: () => { bridgePort: boolean; liveLook: boolean },
  value: unknown,
): void {
  const request = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const record = (request.record && typeof request.record === "object" ? request.record : {}) as LookContent;
  if (request.what === "enable") service.enable(capabilities(), record);
  if (request.what === "change") service.change(record);
  if (request.what === "close") service.close();
}

/** Reads the Floor's own reported bridge and live-look capability flags for one session. */
function liveLookCapabilities(session: LiveSessionService): () => { bridgePort: boolean; liveLook: boolean } {
  return () => {
    const features = paritySupport(capabilitiesForEditor(session.editor, session.syncEpoch)).features;
    return { bridgePort: features.bridgePort, liveLook: features.liveLook };
  };
}
