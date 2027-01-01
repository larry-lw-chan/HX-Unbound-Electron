// The Workbench window's preload: the typed host contract exposed to the page as window.hxApi (and the legacy
// window.hxWebview alias). It resolves dropped File objects to desktop paths and forwards menu actions to subscribers.

import { contextBridge, ipcRenderer, webUtils } from "electron";

import { createBridge } from "./bridge";
import { IPC_CHANNELS } from "../shared/ipc/channels";
import type { FloorJobRequest, MenuAction, ToneViewReply, ToneViewRequest } from "../shared/ipc/contracts";
import type { MenuActionListener, WorkbenchApi } from "../shared/ipc/preload-api";
import type { ServerMessage } from "../shared/protocol/messages";
import type { SettingsFileDialogRequest, SettingsFileDialogResult } from "../shared/types/floorSettings";

const pageOrigin = window.location.origin;
const baseUrl = pageOrigin && pageOrigin !== "null" ? pageOrigin : "hxapp://app";

const bridge = createBridge({
  baseUrl,
  /** Implements the `invoke` helper in the preload module. */
  invoke: (channel, payload) => ipcRenderer.invoke(channel, payload),
});

const menuListeners = new Set<MenuActionListener>();

/** Returns the file path. */
function filePath(file: File): string | null {
  try {
    return webUtils.getPathForFile(file) || null;
  } catch {
    // Not a desktop file: the drop is ignored.
    return null;
  }
}

/** Exports the preset. */
function exportPreset(): Promise<ServerMessage[]> {
  return Promise.resolve()
    .then(() => ipcRenderer.invoke(IPC_CHANNELS.savePreset) as Promise<unknown>)
    .then((messages) => bridge.deliver(messages))
    .catch((error) =>
      bridge.deliver([
        {
          type: "notice",
          text: `The preset could not be exported: ${(error as Error).message}`,
        },
      ]),
    );
}

/** Handles the menu action event. */
function onMenuAction(listener: MenuActionListener): () => void {
  menuListeners.add(listener);
  return () => {
    menuListeners.delete(listener);
  };
}

const api: WorkbenchApi = {
  /** Adds the event listener. */
  addEventListener(type, callback) {
    bridge.webview.addEventListener(type, callback);
  },
  /** Removes the event listener. */
  removeEventListener(type, callback) {
    bridge.webview.removeEventListener(type, callback);
  },
  /** Returns the post message. */
  postMessage(raw) {
    bridge.webview.postMessage(raw);
  },
  /** Imports the drop. */
  importDrop(kind, files) {
    const offered = Array.from(files || []);
    const paths: string[] = [];
    const unresolved: string[] = [];
    for (const file of offered) {
      const found = filePath(file);
      if (found) paths.push(found);
      else unresolved.push(file.name || "Dropped file");
    }
    return bridge.dropFiles(kind, paths, unresolved);
  },
  exportPreset,
  /** Implements the `liveStatus` helper in the preload module. */
  liveStatus() {
    return bridge.liveStatus();
  },
  /** Implements the `reloadBoot` helper in the preload module. */
  reloadBoot() {
    return bridge.reloadBoot();
  },
  onMenuAction,
  settingsFiles(request: SettingsFileDialogRequest) {
    return ipcRenderer.invoke(IPC_CHANNELS.settingsFiles, request) as Promise<SettingsFileDialogResult>;
  },
  /** Stops the running whole-Floor job or continues a stopped restore. */
  floorJob(request: FloorJobRequest) {
    return ipcRenderer.invoke(IPC_CHANNELS.floorJob, request) as Promise<boolean>;
  },
  /** Opens, places, inspects or closes the embedded TONE3000 view. */
  toneView(request: ToneViewRequest) {
    return ipcRenderer.invoke(IPC_CHANNELS.toneView, request) as Promise<ToneViewReply>;
  },
};

ipcRenderer.on(IPC_CHANNELS.messages, (_event, messages: unknown) => bridge.deliver(messages));
ipcRenderer.on(IPC_CHANNELS.action, (_event, action: MenuAction) => {
  for (const listener of Array.from(menuListeners)) listener(action);
});

contextBridge.exposeInMainWorld("hxApi", api);
// Compatibility alias for code and guard tests written against the pre-Phase-3 name.
contextBridge.exposeInMainWorld("hxWebview", api);

if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", () => {
    void bridge.boot();
  });
else void bridge.boot();
