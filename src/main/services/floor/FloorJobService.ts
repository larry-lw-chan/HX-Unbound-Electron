// One long Floor job at a time: start, progress, orderly stop, final outcome and resume flag.
// Workers report progress through the job handle; the service never invents a successful outcome.

import { randomUUID } from "node:crypto";

import type { FloorJobKind, FloorJobStatus, FloorJobView } from "../../../shared/types/floorPlaces";
import type { ServerMessage } from "../../../shared/protocol/messages";

export interface FloorJobRun {
  readonly id: string;
  /** Reports completed units out of the job's total. */
  progress(done: number, of: number, label?: string): void;
  /** True once the player asked to stop; the job stops between whole units. */
  cancelled(): boolean;
}

export interface FloorJobResult {
  status: "done" | "stopped" | "failed";
  outcome?: string;
  resumable?: boolean;
}

type FloorJobEvent = (message: ServerMessage) => void;

export class FloorJobService {
  private active: { view: FloorJobView; cancel: boolean } | null = null;

  constructor(private readonly emit: FloorJobEvent = () => undefined) {}

  /** The current job, if any. */
  current(): FloorJobView | null {
    return this.active ? { ...this.active.view } : null;
  }

  /** Runs one job, refusing while another is still running. */
  async run(
    kind: FloorJobKind,
    of: number,
    work: (run: FloorJobRun) => Promise<FloorJobResult>,
  ): Promise<FloorJobView> {
    if (this.active) throw new Error("Another Floor job is still running.");
    const view = this.begin(kind, of);
    this.active = { view, cancel: false };
    this.publish();
    await this.execute(view, this.handle(view), work);
    this.publish();
    const finished = { ...view };
    this.active = null;
    return finished;
  }

  /** Builds the running view for a new job. */
  private begin(kind: FloorJobKind, of: number): FloorJobView {
    return { id: randomUUID(), kind, status: "running", done: 0, of, resumable: false };
  }

  /** Builds the handle a job uses to report progress and see a stop request. */
  private handle(view: FloorJobView): FloorJobRun {
    return {
      id: view.id,
      progress: (done, total, label) => this.setProgress(view, done, total, label),
      cancelled: () => this.active?.cancel === true,
    };
  }

  /** Records progress on the active job and publishes it. */
  private setProgress(view: FloorJobView, done: number, total: number, label?: string): void {
    if (!this.active) return;
    view.done = done;
    view.of = total;
    if (label !== undefined) view.label = label;
    this.publish();
  }

  /** Runs the job body and records its result, including an unexpected failure. */
  private async execute(
    view: FloorJobView,
    run: FloorJobRun,
    work: (run: FloorJobRun) => Promise<FloorJobResult>,
  ): Promise<void> {
    try {
      const result = await work(run);
      view.status = result.status;
      if (result.outcome !== undefined) view.outcome = result.outcome;
      view.resumable = result.resumable === true;
    } catch (error) {
      view.status = "failed";
      view.outcome = error instanceof Error ? error.message : String(error);
    }
  }

  /** Asks the running job to stop at its next safe checkpoint. */
  stop(): boolean {
    if (!this.active || this.active.cancel) return false;
    this.active.cancel = true;
    if (this.active.view.status === "running") this.active.view.status = "stopping";
    this.publish();
    return true;
  }

  /** Publishes the job view to the renderer. */
  private publish(): void {
    if (this.active) this.emit({ type: "job", job: { ...this.active.view } });
  }
}

/** True when a status is terminal for a job. */
export function isFinishedJob(status: FloorJobStatus): boolean {
  return status === "stopped" || status === "failed" || status === "done";
}
