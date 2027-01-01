// Main live-look coordinator: the Floor's look is read once through the persistent floor_look.py
// live worker, every look change goes to the Floor at once without Save or Apply, the worker
// saves it in the background, and the state the Workbench chip reads is emitted after each event.
// Closing with a change says which saved look to put back on the Floor's screen.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ServerMessage } from "../../../shared/protocol/messages";
import type { LookState } from "../../../shared/types/floorLookLive";
import {
  applyLiveLookEvent,
  liveLookId,
  liveLookRequestLine,
  type LiveLookEvent,
} from "../../../domain/backend/floorlook/liveLookProtocol";
import {
  beginLiveLook,
  closeLiveLook,
  liveLookChange,
  liveLookOff,
  liveLookUnavailable,
  type LiveLookState,
  type LookContent,
} from "../../../domain/backend/floorlook/liveLookState";
import type { LinkBridgeHost } from "./LinkBridgeHost";

interface LiveLookHandlers {
  onEvent: (event: LiveLookEvent) => void;
  onExit: (gone: boolean) => void;
}

export interface LiveLookSession {
  running: boolean;
  start(): boolean;
  send(line: string): boolean;
  stop(): void;
}

export interface LiveLookServiceOptions {
  host: LinkBridgeHost;
  /** Builds the one persistent worker session whose events come back through the handlers. */
  createSession: (handlers: LiveLookHandlers) => LiveLookSession;
  emit: (message: ServerMessage) => void;
  /** Where a look change's own input file is written for the worker to read. */
  folder: string;
}

export class LiveLookService {
  private state: LiveLookState = liveLookOff();
  private session: LiveLookSession | null = null;

  constructor(private readonly options: LiveLookServiceOptions) {}

  /** The state the chip and the look service read. */
  status(): LiveLookState {
    return this.state;
  }

  /** Turns live look on for a capable Floor: the worker starts its one read; unavailable says why. */
  enable(capabilities: { bridgePort?: boolean; liveLook?: boolean }, record: LookContent): boolean {
    this.state = beginLiveLook(capabilities, record);
    if (this.state.status === "unavailable") {
      this.emit();
      return false;
    }
    const session = this.ensureSession();
    if (!session.start()) {
      this.state = liveLookUnavailable(this.state, "The live look worker could not start.");
      this.emit();
      return false;
    }
    this.emit();
    return true;
  }

  /** A look change: written to the Floor at once; false means the caller's Apply/Save path must take it. */
  change(record: LookContent): boolean {
    if (this.state.status === "off" || this.state.status === "unavailable") return false;
    this.state = liveLookChange(this.state, record);
    const session = this.ensureSession();
    if (!session.start() || !this.sendLook(session, record)) {
      this.state = liveLookUnavailable(this.state, "The live look worker is not running.");
      this.emit();
      return false;
    }
    this.emit();
    return true;
  }

  /** One worker line: its state, the live/saved answers, a failure, or the link going away. */
  event(event: LiveLookEvent): void {
    this.state = applyLiveLookEvent(this.state, event);
    if (event.event === "gone") this.session = null;
    this.emit();
  }

  /** Closes live look: stops the worker and says which saved look (if any) to put back on the Floor. */
  close(): LookContent | null {
    const { state, restore } = closeLiveLook(this.state);
    this.session?.stop();
    this.session = null;
    this.state = state;
    this.emit();
    return restore;
  }

  /** Allocates the one worker session lazily, wired to this service's event and exit answers. */
  private ensureSession(): LiveLookSession {
    if (this.session) return this.session;
    const created = this.options.createSession({
      onEvent: (event) => this.event(event),
      onExit: (gone) => this.workerEnded(gone),
    });
    this.session = created;
    this.options.host.setSession(created);
    return created;
  }

  /** Writes the look's own input file and asks the worker for it by its name. */
  private sendLook(session: LiveLookSession, record: LookContent): boolean {
    const id = liveLookId(record);
    try {
      mkdirSync(this.options.folder, { recursive: true });
      const input = join(this.options.folder, `look-${id}.json`);
      writeFileSync(input, JSON.stringify(record));
      return session.send(liveLookRequestLine({ do: "look", look: id, input }));
    } catch {
      return false;
    }
  }

  /** A worker that ended outside close: the link was lost or the worker failed. */
  private workerEnded(gone: boolean): void {
    if (this.state.status === "off") return;
    this.session = null;
    this.state = gone
      ? liveLookUnavailable(this.state, "The link to the Floor was lost.", "lost")
      : liveLookUnavailable(this.state, "The live look worker ended.");
    this.emit();
  }

  /** Emits the LookState message the Workbench chip and look service read. */
  private emit(): void {
    this.options.emit({ type: "liveLook", look: this.toLookState() });
  }

  /** The shared DTO shape of the live-look state. */
  private toLookState(): LookState {
    return {
      record: this.state.record,
      saved: this.state.saved,
      live: this.state.live,
      status: this.state.status,
      bridge: this.state.bridge === "noBridgePort" ? "no-bridge-port" : this.state.bridge,
      ...(this.state.reason === undefined ? {} : { reason: this.state.reason }),
    };
  }
}
