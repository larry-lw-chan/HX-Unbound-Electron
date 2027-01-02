// Worker-side live-look bridge: builds the LiveLookService over the pinned floor_look.py tool,
// gates enabling on the session's reported bridge/live-look capabilities, and routes the liveLook
// ask's enable, change and close requests.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { ServerMessage } from "../../shared/protocol/messages";
import type { LiveSessionService } from "../../domain/backend/live";
import type { LiveWorkerOpenOptions } from "../../domain/backend/live/liveWorkerProtocol";
import { paritySupport } from "../../domain/backend/firmware/capabilities";
import type { LiveLookEvent } from "../../domain/backend/floorlook/liveLookProtocol";
import type { LookContent } from "../../domain/backend/floorlook/liveLookState";
import { capabilitiesForEditor } from "../services/floor/FirmwareBlockService";
import { FloorLiveSession } from "../services/floor/FloorLiveSession";
import { floorReadiness, floorToolScript } from "../services/floor/FloorReadiness";
import { LinkBridgeHost } from "../services/floor/LinkBridgeHost";
import { prepareLiveLookCatalog } from "../services/floor/LiveLookCatalog";
import { LiveLookService, type LiveLookSession } from "../services/floor/LiveLookService";
import { floorToolRoots, runtimeOf, toEnv } from "./LiveWorkerSupport";
import { LiveToolBridge } from "../services/floor/LiveToolBridge";

/** The worker's live-look service and the ask handler that drives it. */
export interface LiveLookWorker {
  service: LiveLookService;
  handle(value: unknown): ServerMessage[];
  close(): void;
}

/** The store record the live tool reads and the two paths it checks against. */
interface LiveLookStore {
  record: LookContent;
  storePath: string;
  recordPath: string;
}

export type LiveLookStoreSource = () => LiveLookStore | null;

/** The handlers LiveLookService gives its persistent worker session. */
interface LiveLookHandlers {
  onEvent: (event: LiveLookEvent) => void;
  onExit: (gone: boolean) => void;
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
  storeFor?: LiveLookStoreSource,
): LiveLookWorker {
  const launch = liveLookLaunch(options, settings, floorArt);
  const bridge =
    session.editor.setBridgeSink && session.editor.writeBridgeFrame ? new LiveToolBridge(session.editor) : null;
  bridge?.start();
  const service = new LiveLookService({
    host: new LinkBridgeHost(),
    folder: join(dataFolder, "live-look"),
    emit,
    createSession: sessionFactory(options, launch, storeFor, bridge, dataFolder),
  });
  const capabilities = liveLookCapabilities(session, bridge);
  return {
    service,
    handle: liveLookHandler(service, capabilities, storeFor),
    close: () => {
      service.close();
      bridge?.stop();
    },
  };
}

/** An empty worker session when the tool or its store is not available. */
function stoppedSession(): LiveLookSession {
  return { running: false, start: () => false, send: () => false, stop: () => undefined };
}

/** Creates the persistent floor_look.py session, writing the store the live tool reads. */
function sessionFactory(
  options: LiveWorkerOpenOptions,
  launch: ReturnType<typeof liveLookLaunch>,
  storeFor?: LiveLookStoreSource,
  bridge: LiveToolBridge | null = null,
  dataFolder = "",
): (handlers: LiveLookHandlers) => LiveLookSession {
  return (handlers) => {
    if (launch.runtime === null || launch.script === null) return stoppedSession();
    const live = storeFor?.();
    if (storeFor && !live) return stoppedSession();
    if (live) {
      mkdirSync(dirname(live.storePath), { recursive: true });
      writeFileSync(live.storePath, JSON.stringify(live.record));
    }
    const env = toEnv(options.env);
    const hxEditRes = bridge ? prepareLiveLookCatalog(dataFolder, options.resources, options.rendererRoot) : null;
    if (bridge) {
      env.HX_LINK = "pipe";
      env.HXU_LINK_PIPE = bridge.path;
      env.HX_LINK_PACE = "1";
    }
    return new FloorLiveSession({
      command: launch.runtime.command,
      script: launch.script,
      ...(live ? { storePath: live.storePath, recordPath: live.recordPath } : {}),
      ...(hxEditRes ? { hxEditRes } : {}),
      env,
      onEvent: handlers.onEvent,
      onExit: handlers.onExit,
    });
  };
}

/** Builds the worker's ask handler over the store source and capability gate. */
function liveLookHandler(
  service: LiveLookService,
  capabilities: () => { bridgePort: boolean; liveLook: boolean },
  storeFor?: LiveLookStoreSource,
): (value: unknown) => ServerMessage[] {
  return (value) => {
    const request = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const current = storeFor?.();
    if (storeFor && (request.what === "enable" || request.what === "change") && !current)
      return [{ type: "notice", text: "Send the look to the Floor first, then turn on live look." }];
    const record = (current?.record ??
      (request.record && typeof request.record === "object" ? request.record : {})) as LookContent;
    routeLiveLook(service, capabilities, value, record);
    return [];
  };
}

/** Sends a live change after a look action once live look is on, then returns the action's messages. */
export function liveLookAfterAnswer(
  worker: LiveLookWorker | null,
  request: unknown,
  answer: ServerMessage[] | Promise<ServerMessage[]>,
): ServerMessage[] | Promise<ServerMessage[]> {
  const name = request && typeof request === "object" ? (request as Record<string, unknown>).name : undefined;
  if (!worker || name !== "look" || worker.service.status().status === "off") return answer;
  return Promise.resolve(answer).then((messages) => {
    worker.handle({ what: "change" });
    return messages;
  });
}

/** Routes one liveLook ask value to the published service. */
function routeLiveLook(
  service: LiveLookService,
  capabilities: () => { bridgePort: boolean; liveLook: boolean },
  value: unknown,
  record: LookContent,
): void {
  const request = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (request.what === "enable") service.enable(capabilities(), record);
  if (request.what === "change") service.change(record);
  if (request.what === "close") service.close();
}

/** Reads the Floor's own reported bridge and live-look capability flags for one session. */
function liveLookCapabilities(
  session: LiveSessionService,
  bridge: LiveToolBridge | null,
): () => { bridgePort: boolean; liveLook: boolean } {
  if (bridge) return () => ({ bridgePort: bridge.listening, liveLook: bridge.listening });
  return () => {
    const features = paritySupport(capabilitiesForEditor(session.editor, session.syncEpoch)).features;
    return { bridgePort: features.bridgePort, liveLook: features.liveLook };
  };
}
