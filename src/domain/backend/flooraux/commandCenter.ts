// Command Center definitions: the 24 assignable controller positions of a Floor preset and the rules
// for editing a position's type, value, label and colour. A value is editable only when the position
// has a range; copy-all / paste-all / clear-all act on the whole set as one batch.

import type { CommandCenterPosition } from "../../../shared/types/floorAux";

/** The Floor's Command Center has 24 assignable positions. */
const COMMAND_CENTER_COUNT = 24;

/** The longest label a Command Center position accepts. */
const COMMAND_CENTER_LABEL_MAX = 20;

export interface CommandCenterState {
  positions: CommandCenterPosition[];
  /** The assignment types the session can offer, by id. */
  types: Record<string, unknown>;
  /** The colours a position may take; empty means any is refused until set. */
  colors: string[];
  copiedAll: boolean;
}

/** A plain record, or null for anything else. */
function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** The 24 empty positions and their initial view state. */
export function emptyCommandCenter(): CommandCenterState {
  const positions: CommandCenterPosition[] = [];
  for (let index = 1; index <= COMMAND_CENTER_COUNT; index += 1) {
    positions.push({ index, source: index, type: 0, label: "", colour: "" });
  }
  return { positions, types: {}, colors: [], copiedAll: false };
}

/** Validates the stored Command Center state of a session. */
export function isCommandCenterState(value: unknown): value is CommandCenterState {
  const state = recordOf(value);
  if (!state || !Array.isArray(state.positions) || state.positions.length !== COMMAND_CENTER_COUNT) return false;
  if (!Array.isArray(state.colors) || typeof state.copiedAll !== "boolean" || !recordOf(state.types)) return false;
  return state.positions.every((item) => isCommandCenterPosition(item));
}

/** True for one Command Center position record. */
function isCommandCenterPosition(value: unknown): value is CommandCenterPosition {
  const item = recordOf(value);
  if (!item) return false;
  if (typeof item.index !== "number" || !Number.isInteger(item.index)) return false;
  if (typeof item.source !== "number" || typeof item.type !== "number") return false;
  if (item.label !== undefined && typeof item.label !== "string") return false;
  if (item.colour !== undefined && typeof item.colour !== "string") return false;
  return item.value === undefined || typeof item.value === "number" || typeof item.value === "string";
}

/** Finds the position one request names, by `source` (and falling back to the position index). */
export function commandCenterPosition(state: CommandCenterState, source: unknown): CommandCenterPosition | null {
  if (typeof source !== "number" || !Number.isInteger(source)) return null;
  return state.positions.find((item) => item.source === source || item.index === source) ?? null;
}

/** True when the position's value cannot be changed: flagged read-only or offered no range. */
export function isReadOnlyPosition(position: CommandCenterPosition): boolean {
  if (position.readOnly === true) return true;
  return Array.isArray(position.values) && position.values.length === 0;
}

/** Sets a type, value, label or colour on one position; returns the refusal text, or null. */
export function editCommandCenterPosition(
  state: CommandCenterState,
  source: unknown,
  field: unknown,
  value: unknown,
): string | null {
  const position = commandCenterPosition(state, source);
  if (!position) return "That Command Center position is not in the preset.";
  if (field === "type") return applyType(position, value);
  if (field === "value") return applyValue(position, value);
  if (field === "label") return applyLabel(position, value);
  if (field === "colour") return applyColour(state, position, value);
  return "Unknown Command Center field.";
}

/** Applies a type id to one position. */
function applyType(position: CommandCenterPosition, value: unknown): string | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return "Invalid Command Center type.";
  position.type = value;
  delete position.typeName;
  return null;
}

/** Applies a value to one position, refusing a read-only or non-scalar value. */
function applyValue(position: CommandCenterPosition, value: unknown): string | null {
  if (isReadOnlyPosition(position)) return "That Command Center value is read-only.";
  if (typeof value !== "number" && typeof value !== "string") return "Invalid Command Center value.";
  if (Array.isArray(position.values) && position.values.length > 0) {
    const allowed = position.values.some((item) => item.value === value || item.name === value);
    if (!allowed) return "That value is not offered by this Command Center type.";
  }
  position.value = value;
  return null;
}

/** Applies a label to one position, bounded to the longest allowed label. */
function applyLabel(position: CommandCenterPosition, value: unknown): string | null {
  if (typeof value !== "string") return "Invalid Command Center label.";
  if (value.length > COMMAND_CENTER_LABEL_MAX)
    return `The label can be at most ${COMMAND_CENTER_LABEL_MAX} characters.`;
  position.label = value;
  return null;
}

/** Applies a colour to one position from the colours the session offers. */
function applyColour(state: CommandCenterState, position: CommandCenterPosition, value: unknown): string | null {
  if (typeof value !== "string") return "Invalid Command Center colour.";
  if (state.colors.length > 0 && !state.colors.includes(value)) return "That colour is not offered here.";
  position.colour = value;
  return null;
}

/** The longest label currently set, used to size the label column. */
export function longestLabel(state: CommandCenterState): number {
  let longest = 0;
  for (const position of state.positions) longest = Math.max(longest, (position.label ?? "").length);
  return longest;
}

/** A deep copy of the whole set, as the copy-all clipboard holds it. */
export function copyAllPositions(state: CommandCenterState): CommandCenterPosition[] {
  return state.positions.map((position) => ({
    ...position,
    ...(position.values ? { values: position.values.map((item) => ({ ...item })) } : {}),
  }));
}

/** Replaces every position's editable fields with the clipboard's, leaving each position's identity. */
export function pasteAllPositions(state: CommandCenterState, copied: readonly CommandCenterPosition[]): void {
  const bySource = new Map(copied.map((position) => [position.source, position]));
  state.positions = state.positions.map((position) => {
    const clip = bySource.get(position.source);
    if (!clip) return position;
    return {
      ...position,
      ...(clip.type !== undefined ? { type: clip.type } : {}),
      ...(clip.value !== undefined ? { value: clip.value } : {}),
      ...(clip.label !== undefined ? { label: clip.label } : {}),
      ...(clip.colour !== undefined ? { colour: clip.colour } : {}),
      ...(clip.values !== undefined ? { values: clip.values.map((item) => ({ ...item })) } : {}),
    };
  });
}

/** Clears every position back to its empty state. */
export function clearAllPositions(state: CommandCenterState): void {
  const fresh = emptyCommandCenter();
  state.positions = fresh.positions;
}
