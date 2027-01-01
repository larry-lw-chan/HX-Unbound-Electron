// Sender-checked IPC for the embedded TONE3000 view: the Workbench window asks to open the view
// on a TONE3000 URL, reports the rectangle it should cover, reads its state or closes it. The
// service owns the view, its allowlist and its lifecycle; this controller only validates the ask.

import { IPC_CHANNELS } from "../../shared/ipc/channels";
import type { ToneViewReply, ToneViewRequest } from "../../shared/ipc/contracts";
import type { ToneViewService } from "../services/ToneViewService";
import type { IIpcController, IpcRouter } from "./IpcRouter";

const CLOSED = { open: false, bounds: null } as const;

export class ToneViewIpcController implements IIpcController {
  constructor(private readonly getService: () => ToneViewService | null) {}

  /** Registers the tone-view channel with the Workbench sender check. */
  register(router: IpcRouter): void {
    router.handle(IPC_CHANNELS.toneView, (event, request: ToneViewRequest): ToneViewReply => {
      const service = this.getService();
      if (!router.isFromWorkbench(event) || !service || !request || typeof request !== "object")
        return { ok: false, state: service?.state() ?? CLOSED };
      return this.answer(service, request);
    });
  }

  /** Runs one validated tone-view request against the service. */
  private answer(service: ToneViewService, request: ToneViewRequest): ToneViewReply {
    if (request.what === "open")
      return { ok: service.open(request.url, request.callback ?? null), state: service.state() };
    if (request.what === "bounds") {
      service.setBounds(request.bounds ?? null);
      return { ok: true, state: service.state() };
    }
    if (request.what === "close") {
      service.close();
      return { ok: true, state: service.state() };
    }
    if (request.what === "state") return { ok: true, state: service.state() };
    return { ok: false, state: service.state() };
  }
}
