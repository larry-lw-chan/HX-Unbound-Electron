// The DemoSessionService TonePort surface for a ToneSession: choose/cancel return page messages
// and status is always the serialisable snapshot.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { notice, toneMessage } from "../session/messages";
import type { TonePort } from "../session/types";
import type { ToneSession, ToneStatus } from "./session";

export class ToneSessionPort implements TonePort {
  private readonly listeners = new Set<(status: Record<string, unknown>) => void>();

  /** Initializes the ToneSessionPort instance and its dependencies. */
  constructor(private readonly session: ToneSession) {}

  /** Implements the `choose` operation. */
  choose(): ServerMessage[] {
    const started = this.session.choose();
    const status = this.session.status;
    if (started) {
      void this.session.wait().then(() => this.notify());
      return [toneMessage(status)];
    }
    return [...notice(status.error || "TONE3000 could not be started."), toneMessage(status)];
  }

  /** Implements the `cancel` operation. */
  cancel(): ServerMessage[] {
    this.session.cancel();
    return [toneMessage(this.session.status)];
  }

  /** Loads a tone picked in the embedded TONE3000 view through the same selection flow. */
  pick(toneId: number): ServerMessage[] {
    const started = this.session.pickTone(toneId);
    const status = this.session.status;
    if (started) {
      void this.session.wait().then(() => this.notify());
      return [toneMessage(status)];
    }
    return [...notice(status.error || "TONE3000 could not be started."), toneMessage(status)];
  }

  /** Returns the status value. */
  get status(): ToneStatus {
    return this.session.status;
  }

  /** Subscribes to settled selection status so preview and tray views can follow a completed download. */
  subscribe(listener: (status: Record<string, unknown>) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Publishes the terminal status after a selection or cancellation settled. */
  private notify(): void {
    const status = this.session.status;
    for (const listener of [...this.listeners]) listener(status);
  }
}
