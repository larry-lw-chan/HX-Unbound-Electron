// Global EQ definitions: the Floor's global equalizer state (bypass, mid gain and its maximum, and
// the band gains) with the validation limits every change is checked against. Global EQ is global to
// the Floor: it is not part of a preset or snapshot.

import type { GlobalEqState } from "../../../shared/types/floorAux";

/** The Floor's Global EQ is a five-band equalizer. */
const GEQ_BAND_COUNT = 5;

/** The largest band gain in dB. */
const GEQ_GAIN_LIMIT = 12;

/** The empty Global EQ: bypassed, flat, with the mid gain at zero. */
export function emptyGlobalEq(): GlobalEqState {
  return {
    on: false,
    midGain: 0,
    midGainMost: GEQ_GAIN_LIMIT,
    values: Array.from({ length: GEQ_BAND_COUNT }, () => 0),
  };
}

/** True for a plausible Global EQ state: a boolean bypass and finite band and mid gains. */
export function isGlobalEqState(value: unknown): value is GlobalEqState {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const state = value as Record<string, unknown>;
  if (typeof state.on !== "boolean") return false;
  if (typeof state.midGain !== "number" || typeof state.midGainMost !== "number") return false;
  if (!Array.isArray(state.values) || state.values.length === 0) return false;
  return state.values.every((item) => typeof item === "number" && Number.isFinite(item));
}

/** Sets the Global EQ bypass; returns the refusal text or null. */
export function setGlobalEqOn(state: GlobalEqState, value: unknown): string | null {
  if (typeof value !== "boolean") return "The Global EQ bypass must be on or off.";
  state.on = value;
  return null;
}

/** Sets the mid gain within its maximum; returns the refusal text or null. */
export function setGlobalEqMidGain(state: GlobalEqState, value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return "The mid gain must be a number.";
  if (Math.abs(value) > state.midGainMost)
    return `The mid gain must be between -${state.midGainMost} and ${state.midGainMost}.`;
  state.midGain = value;
  return null;
}

/** Sets one band's gain within the band limit; returns the refusal text or null. */
export function setGlobalEqBand(state: GlobalEqState, band: unknown, value: unknown): string | null {
  if (typeof band !== "number" || !Number.isInteger(band) || band < 0 || band >= state.values.length)
    return "That Global EQ band is not in the Floor's equalizer.";
  if (typeof value !== "number" || !Number.isFinite(value)) return "The band gain must be a number.";
  if (Math.abs(value) > GEQ_GAIN_LIMIT)
    return `The band gain must be between -${GEQ_GAIN_LIMIT} and ${GEQ_GAIN_LIMIT}.`;
  state.values[band] = value;
  return null;
}
