// Wiring of the embedded TONE3000 view into the application: the lazily created view service,
// its Electron WebContentsView adapter and the sender-checked IPC controller, kept out of the
// Application class so its shape stays inside the service budget.

import type { BrowserWindow, WebContentsView as ElectronView, WebPreferences } from "electron";

import type { ServerMessage } from "../../shared/protocol/messages";
import type { IpcRouter } from "../ipc/IpcRouter";
import { ToneViewIpcController } from "../ipc/ToneViewIpcController";
import { ToneViewService } from "../services/ToneViewService";
import { electronToneViewFactory } from "../services/ToneViewElectron";

export interface ToneViewWiring {
  newView: (webPreferences: WebPreferences) => ElectronView;
  window: () => BrowserWindow | null;
  send: (messages: ServerMessage[]) => void;
  /** Routes a picked tone through the existing tone flow (the live session's tone port). */
  pick?: (toneId: string) => void;
}

/** Registers the tone-view IPC controller with a service created on the first page request. */
export function registerToneView(router: IpcRouter, wiring: ToneViewWiring): void {
  let service: ToneViewService | null = null;
  const get = (): ToneViewService =>
    (service ??= new ToneViewService({
      factory: electronToneViewFactory({ newView: wiring.newView, window: wiring.window }),
      emit: (message) => wiring.send([message]),
      onPicked: (toneId) => wiring.send([{ type: "notice", text: `TONE3000 tone ${toneId} is picked.` }]),
    }));
  router.register(new ToneViewIpcController(get));
}
