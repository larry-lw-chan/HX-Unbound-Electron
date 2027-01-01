// The line protocol with the pinned floor_look.py live worker: the editor's look/save/forget/quit
// asks, the worker's state/live/saved/error/gone events, how a look is named by its content hash,
// and how an event moves the LiveLookState model.

import { sha256 } from "../session/sha256";
import type { LiveLookState, LookContent } from "./liveLookState";
import { liveLookSaved, liveLookUnavailable } from "./liveLookState";

export interface LiveLookEvent {
  event: string;
  /** The name (hash) of the look an answer belongs to. */
  look?: string;
  why?: string;
  message?: string;
  /** The worker still has a save to do after this answer. */
  saving?: boolean;
  [key: string]: unknown;
}

export type LiveLookRequest =
  { do: "look"; look: string; input: string } | { do: "save" } | { do: "forget" } | { do: "quit" };

/** The name a look content is asked and answered by: the SHA-256 of its canonical JSON. */
export function liveLookId(record: LookContent): string {
  return sha256(new TextEncoder().encode(canonicalJson(record)));
}

/** JSON with object keys sorted, so two equal looks have one name. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** One request line for the worker's stdin. */
export function liveLookRequestLine(request: LiveLookRequest): string {
  return `${JSON.stringify(request)}\n`;
}

/** Parses one stdout line; null when the line is not a live-look event. */
export function parseLiveLookEvent(line: string): LiveLookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const event = parsed as { event?: unknown };
  if (typeof event.event !== "string") return null;
  return parsed as LiveLookEvent;
}

/** Whether an answer names the look the state currently asks for. */
function liveLookAnswerMatches(state: LiveLookState, event: LiveLookEvent): boolean {
  if (event.look === undefined) return true;
  return state.record !== null && event.look === liveLookId(state.record);
}

/** Applies one worker event: the read finished, a look is on the Floor, saved, failed, or the link went. */
export function applyLiveLookEvent(state: LiveLookState, event: LiveLookEvent): LiveLookState {
  if (event.event === "state") return liveLookReady(state);
  if (event.event === "live") return liveAnswer(state, event);
  if (event.event === "saved") return savedAnswer(state, event);
  if (event.event === "error") return errorAnswer(state, event);
  if (event.event === "gone") return liveLookUnavailable(state, "The link to the Floor was lost.", "lost");
  return state;
}

/** The read once finished: the saved and live look are the record, unless a change is already waiting. */
function liveLookReady(state: LiveLookState): LiveLookState {
  if (state.status !== "reading") return state;
  const live = state.record ?? null;
  return { ...state, live, saved: state.saved ?? live, status: "upToDate" };
}

/** The look reached the Floor's screen; a pending save keeps the state at saving. */
function liveAnswer(state: LiveLookState, event: LiveLookEvent): LiveLookState {
  if (!liveLookAnswerMatches(state, event)) return state;
  if (event.saving === true) return { ...state, live: state.record, status: "onFloorSaving" };
  return liveLookSaved(state);
}

/** The look was saved to the Floor's card; a newer look still saving keeps the state at saving. */
function savedAnswer(state: LiveLookState, event: LiveLookEvent): LiveLookState {
  if (!liveLookAnswerMatches(state, event)) return state;
  if (event.saving === true) return { ...state, live: state.record, status: "onFloorSaving" };
  return liveLookSaved(state);
}

/** A failed answer: "stale" reads the Floor again; anything else makes live look unavailable with its words. */
function errorAnswer(state: LiveLookState, event: LiveLookEvent): LiveLookState {
  if (event.why === "stale") return { ...state, status: "reading" };
  return liveLookUnavailable(state, event.message || event.why || "The live look failed.");
}
