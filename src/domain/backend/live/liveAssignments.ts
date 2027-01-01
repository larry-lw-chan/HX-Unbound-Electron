// The live session's controller, footswitch and snapshot assignment port (live_assign.py).

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { clearBlockAssignments } from "../helix/helixAssignWrite";
import { GRID_SIZE } from "../helix/helixBlob";
import type { SessionBlock } from "../session/types";
import {
  assignmentBlock,
  flatOf,
  selectedExactly,
  type AssignmentContext,
  type SwitchConfig,
} from "./liveAssignmentShared";
import { applyAssignmentState } from "./liveAssignmentRead";
import { switchField } from "./liveAssignmentSwitch";
import { bypassIndexField, controllerField, midiBypassField } from "./liveAssignmentWrites";
import { gridIndexOf } from "./liveBlobRead";
import type { LiveAssignmentsPort, LiveDeferredPorts, LiveHost } from "./liveTypes";

const CONTROLLER_FIELDS = new Set(["controller", "min", "max", "cc"]);
const SWITCH_FIELDS = new Set(["fsMomentary", "fsLabel", "fsColor"]);

/** Creates a copy with assignments. */
export function withAssignments(host: LiveHost, ports: LiveDeferredPorts | undefined): LiveDeferredPorts {
  const resolved = { ...ports };
  if (!resolved.assignments) resolved.assignments = new LiveAssignments(host);
  return resolved;
}

class LiveAssignments implements LiveAssignmentsPort {
  private readonly host: LiveHost;
  private readonly switches = new Map<string, SwitchConfig>();

  /** Initializes the LiveAssignments instance and its dependencies. */
  constructor(host: LiveHost) {
    this.host = host;
  }

  /** Implements the `forget` helper in the live assignments module. */
  forget(): void {
    this.switches.clear();
  }

  /** Applies the to state. */
  applyToState(): void {
    applyAssignmentState(this.context());
  }

  /** Implements the `handle` operation. */
  handle(value: unknown): ServerMessage[] {
    if (!isRecord(value)) return this.host.notice("Invalid assignment request.");
    const block = assignmentBlock(this.host);
    if (!block) return this.host.notice("Select a chain block before editing its assignments.");
    if (!selectedExactly(this.host, block)) {
      return this.host.notice("Select the block before editing its assignments.");
    }
    const flat = flatOf(block);
    const grid = gridIndexOf(block);
    if (flat === null || grid === null) return this.host.notice("That block has no assignments.");
    return this.writeValue(value, block, flat, grid);
  }

  /** Implements the `context` helper in the live assignments module. */
  private context(): AssignmentContext {
    return { host: this.host, switches: this.switches };
  }

  /** Writes the value. */
  private writeValue(value: Record<string, unknown>, block: SessionBlock, flat: number, grid: number): ServerMessage[] {
    const field = value.field;
    const ctx = this.context();
    const previous = this.host.blob;
    if (typeof field === "string" && CONTROLLER_FIELDS.has(field)) {
      return controllerField(ctx, block, grid, value, previous);
    }
    if (field === "fsIndex") return bypassIndexField(ctx, flat, value, previous);
    if (field === "fsCc") return midiBypassField(ctx, flat, value, previous);
    if (typeof field === "string" && SWITCH_FIELDS.has(field)) return switchField(ctx, value);
    return this.host.notice("That assignment is not available in the live session yet.");
  }
}

/** Clears the selected block's controller and bypass assignments as one undoable edit. */
export function clearAssignmentsEdit(host: LiveHost, value: unknown): ServerMessage[] | undefined {
  if (!isRecord(value) || value.what !== "clearAssignments") return undefined;
  const named = value.dsp !== undefined || value.id !== undefined ? value : host.state.selected;
  const block = named ? host.findBlock(named) : null;
  if (!block) return host.notice("Select a block before clearing its assignments.");
  const grid = gridIndexOf(block);
  if (grid === null) return host.notice("That block has no assignments.");
  const previous = host.blob;
  const removed = clearBlockAssignments(host.sections, block.dsp * GRID_SIZE + grid);
  if (removed === 0) return host.notice("That block has no assignments to clear.");
  host.commitBlob(previous);
  host.ports.assignments?.forget?.();
  host.ports.assignments?.applyToState?.();
  host.refresh();
  return host.messages();
}
