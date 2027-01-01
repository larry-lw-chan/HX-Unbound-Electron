// Sender-checked IPC for the one long Floor job: a stop request and a continue request.
// Only the Workbench window may ask; everything else is refused without touching the job.

import { IPC_CHANNELS } from "../../shared/ipc/channels";
import type { FloorJobRequest } from "../../shared/ipc/contracts";
import type { FloorJobService } from "../services/floor/FloorJobService";
import type { IIpcController, IpcRouter } from "./IpcRouter";

export interface FloorJobIpcOptions {
  getJobs: () => FloorJobService | null;
  /** Continues a stopped restore; false when there is nothing to continue. */
  resumeRestore?: () => boolean;
}

/** Handles the renderer's stop/continue asks for the whole-Floor job. */
export class FloorJobIpcController implements IIpcController {
  constructor(private readonly options: FloorJobIpcOptions) {}

  /** Registers the floor-job channel with sender check and request validation. */
  register(router: IpcRouter): void {
    router.handle(IPC_CHANNELS.floorJob, (event, request: FloorJobRequest) => {
      if (!router.isFromWorkbench(event)) return false;
      if (!request || typeof request !== "object") return false;
      if (request.what === "stop") return this.options.getJobs()?.stop() ?? false;
      if (request.what === "resumeRestore") return this.options.resumeRestore?.() ?? false;
      return false;
    });
  }
}
