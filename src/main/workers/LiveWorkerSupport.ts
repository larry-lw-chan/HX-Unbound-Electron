// Binding the live worker to HX Edit's catalog, the NAM sidecar, the app's Python runtime and the browser.

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import type { FloorAssetFolders } from "../services/floor/FloorStoreBuilder";
import type { LiveWorkerOpenOptions } from "../../domain/backend/live/liveWorkerProtocol";
import type { LiveSessionService } from "../../domain/backend/live";
import type { ServerMessage } from "../../shared/protocol/messages";
import { loadDemoCatalog } from "../services/DemoCatalogLoader";
import type { LiveNamConverter } from "../services/LiveLibraryConverter";
import { createLiveNamConverter } from "../services/LiveLibraryConverter";
import { LiveLibraryService, liveLibraryFolder } from "../services/LiveLibraryService";
import { createLiveToneHost, type LiveToneHost } from "../services/LiveToneHost";
import { PythonRuntimeLocator } from "../services/PythonRuntimeLocator";
import { ToneKeyStore } from "../services/ToneKeyStore";
import { repoRoot } from "../services/paths";

/** The browser capability the worker entry point bridges to the main process. */
export interface LiveWorkerBrowser {
  open(url: string): Promise<boolean>;
  cancelPending(): void;
}

/** Returns the error text. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Checks whether the value is a record. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Implements the `foldersFrom` helper in the live worker support module. */
export function foldersFrom(loaded: { folders: Partial<Record<string, string>> }): Record<string, string> {
  const folders: Record<string, string> = {};
  for (const [host, folder] of Object.entries(loaded.folders)) {
    if (typeof folder === "string" && folder) folders[host] = folder;
  }
  return folders;
}

/** Implements the `floorFolders` helper in the live worker support module. */
export function floorFolders(loaded: { folders: Partial<Record<string, string>> }): FloorAssetFolders {
  return loaded.folders as FloorAssetFolders;
}

/** Converts the value to env. */
export function toEnv(env: Record<string, string | undefined> | undefined): NodeJS.ProcessEnv {
  if (env === undefined) return {};
  return { ...env };
}

/** Returns the resource text. */
export function resourceText(resources: string, name: string): string | undefined {
  try {
    return readFileSync(path.join(resources, name), "utf8");
  } catch {
    return undefined;
  }
}

/** Implements the `settingsFile` helper in the live worker support module. */
export function settingsFile(env: NodeJS.ProcessEnv): string {
  return path.join(path.dirname(liveLibraryFolder(env)), "settings.json");
}

/** Implements the `runtimeOf` helper in the live worker support module. */
export function runtimeOf(options: LiveWorkerOpenOptions): ReturnType<PythonRuntimeLocator["resolve"]>["runtime"] {
  return new PythonRuntimeLocator({
    env: toEnv(options.env),
    ...(options.backendRoot ? { backendRoot: options.backendRoot } : {}),
  }).resolve().runtime;
}

/** Implements the `floorToolRoots` helper in the live worker support module. */
export function floorToolRoots(options: LiveWorkerOpenOptions): string[] {
  const roots = [path.join(repoRoot(), "lib", "hx-unbound-floor")];
  if (options.backendRoot) roots.unshift(path.join(options.backendRoot, "lib", "hx-unbound-floor"));
  return roots;
}

/** Implements the `liveLibrary` helper in the live worker support module. */
export function liveLibrary(
  loaded: Awaited<ReturnType<typeof loadDemoCatalog>>,
  options: LiveWorkerOpenOptions,
  converter: LiveNamConverter | undefined,
): LiveLibraryService {
  const env = toEnv(options.env);
  const rules = loaded.options.iconRules;
  return new LiveLibraryService({
    folder: liveLibraryFolder(env),
    ...(rules ? { iconRules: rules, pickerGroups: loaded.options.pickerGroups, knownIcons: rules.iconIds } : {}),
    ...(converter ? { converter: converter.converter, close: converter.close } : {}),
  });
}

/** Implements the `liveToneHost` helper in the live worker support module. */
export function liveToneHost(
  library: LiveLibraryService,
  options: LiveWorkerOpenOptions,
  converter: LiveNamConverter | undefined,
  browser: LiveWorkerBrowser | undefined,
): LiveToneHost {
  const env = toEnv(options.env);
  const keyStore = new ToneKeyStore({
    env,
    platform: process.platform,
    home: env.HOME || env.USERPROFILE || homedir(),
  });
  return createLiveToneHost(library.repository, {
    keyStore,
    /** Opens the browser. */
    openBrowser: async (url) => (browser ? await browser.open(url) : false),
    ...(converter ? { converter: converter.converter } : {}),
  });
}

/** Creates the live converter. */
export function createLiveConverter(options: LiveWorkerOpenOptions): ReturnType<typeof createLiveNamConverter> {
  return createLiveNamConverter({
    env: toEnv(options.env),
    ...(options.backendRoot ? { backendRoot: options.backendRoot } : {}),
  });
}

/** Polls the session's unit notifications, turning notifications off for good if the path fails. */
export function pollLiveSession(session: LiveSessionService): ServerMessage[] {
  try {
    return session.pollUnitNotifications();
  } catch (error) {
    session.notificationsActive = false;
    throw error;
  }
}

/** Awaits a teardown whose process may already be gone or busy stopping elsewhere. */
export async function quietly(close: () => void | Promise<void>): Promise<void> {
  try {
    await close();
  } catch {
    // Best-effort cleanup at shutdown: the owning process may already be gone.
  }
}
