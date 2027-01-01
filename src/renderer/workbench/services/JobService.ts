// Renderer job projection: the shared server snapshot owns the view, this service exposes the stop/resume asks.

import type { FloorJobView } from "../../../shared/types/floorPlaces";
import type { FloorJobRequest } from "../../../shared/ipc/contracts";
import type { WorkbenchStore, WorkbenchStoreApi } from "../store/types";

/** Selects the current whole-Floor job for a React selector hook. */
export function selectJob(state: WorkbenchStore): FloorJobView | null {
  return state.server.job ?? null;
}

/** The Workbench's narrow job-control API, when the preload bridge is present. */
function jobApi(): { floorJob(request: FloorJobRequest): Promise<boolean> } | null {
  if (typeof window === "undefined") return null;
  const api = window.hxApi ?? window.hxWebview;
  return api && typeof api.floorJob === "function" ? api : null;
}

export class JobService {
  constructor(
    private readonly store: WorkbenchStoreApi,
    private readonly ask: (name: string, value?: unknown) => void,
  ) {}

  /** The one job the user currently sees. */
  current(): FloorJobView | null {
    return this.store.getState().server.job ?? null;
  }

  /** Asks the host to stop the running job between whole units. */
  async stop(): Promise<boolean> {
    const api = jobApi();
    if (api) return api.floorJob({ what: "stop" });
    this.ask("backup", { what: "filesStop" });
    return false;
  }

  /** Asks the host to continue a stopped restore. */
  async resumeRestore(): Promise<boolean> {
    const api = jobApi();
    if (api) return api.floorJob({ what: "resumeRestore" });
    this.ask("backup", { what: "restoreContinue" });
    return false;
  }
}
