// Live look state: whether the link bridge lets a look change be written to the Floor at once (no
// Save/Send/Apply), the player's look record, the saved and live on-Floor look, and the shown status.
// An unsupported Floor or a lost link is reported as unavailable with its reason, never faked.

type LiveLookStatus = "off" | "reading" | "onFloorSaving" | "upToDate" | "unsaved" | "unavailable";
export type LiveLookBridge = "available" | "noBridgePort" | "busy" | "lost";
export type LookContent = Record<string, unknown>;

export interface LiveLookState {
  status: LiveLookStatus;
  bridge: LiveLookBridge;
  /** The player's look content: scenes, backgrounds and capture pictures. */
  record: LookContent | null;
  /** The last saved-on-Floor look. */
  saved: LookContent | null;
  /** The look currently on the Floor. */
  live: LookContent | null;
  /** Why live look is unavailable, when it is. */
  reason?: string;
}

/** The live-look state before anything was read or changed. */
export function liveLookOff(): LiveLookState {
  return { status: "off", bridge: "available", record: null, saved: null, live: null };
}

/** The bridge capability: the editor link bridge port must be reported by the Floor. */
function liveLookBridge(capabilities: { bridgePort?: boolean }): LiveLookBridge {
  return capabilities.bridgePort === true ? "available" : "noBridgePort";
}

/** The stated reason live look is unavailable, or null when it can be used. */
export function liveLookUnavailableReason(capabilities: { bridgePort?: boolean; liveLook?: boolean }): string | null {
  if (capabilities.bridgePort !== true) return "This Floor does not report the editor link bridge port.";
  if (capabilities.liveLook !== true) return "This firmware does not support live look.";
  return null;
}

/** Opens live look when the player asks for it; an unsupported Floor is unavailable with its reason. */
export function beginLiveLook(
  capabilities: { bridgePort?: boolean; liveLook?: boolean },
  record: LookContent,
): LiveLookState {
  const reason = liveLookUnavailableReason(capabilities);
  if (reason) return { ...liveLookOff(), bridge: liveLookBridge(capabilities), status: "unavailable", record, reason };
  return { ...liveLookOff(), status: "reading", record };
}

/** The read of the Floor's current look: a record that differs from it is unsaved. */
export function liveLookRead(state: LiveLookState, live: LookContent): LiveLookState {
  if (state.status !== "reading") return state;
  const status = state.record && !sameLook(state.record, live) ? "unsaved" : "upToDate";
  return { ...state, live, saved: live, status };
}

/** A record change is written to the Floor at once and shown as saving until it is confirmed. */
export function liveLookChange(state: LiveLookState, record: LookContent): LiveLookState {
  if (state.status === "off" || state.status === "unavailable") return state;
  return { ...state, record, status: "onFloorSaving" };
}

/** The Floor confirmed the change and its background save: live and saved become the record. */
export function liveLookSaved(state: LiveLookState): LiveLookState {
  return { ...state, live: state.record, saved: state.record, status: "upToDate" };
}

/** A failed write or a lost link: live look is unavailable with a stated reason, keeping the last known look. */
export function liveLookUnavailable(
  state: LiveLookState,
  reason: string,
  bridge: LiveLookBridge = "lost",
): LiveLookState {
  return { ...state, status: "unavailable", bridge, reason };
}

/** Closing while a change is unsaved puts the saved look back; returns the look to restore, if any. */
export function closeLiveLook(state: LiveLookState): { state: LiveLookState; restore: LookContent | null } {
  const restore = state.status === "unsaved" || state.status === "onFloorSaving" ? state.saved : null;
  return { state: liveLookOff(), restore };
}

/** Compares two look contents by their content. */
function sameLook(a: LookContent, b: LookContent): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The chip a Workbench shows for the live look: its words and tone. */
export interface LiveLookChip {
  tone: "ok" | "wait" | "warn";
  lead: string;
  rest?: string;
}

/** The chip for a live-look state, or null when live look has nothing to say (off or absent). */
export function liveLookChip(state: { status: string; reason?: string } | null | undefined): LiveLookChip | null {
  if (!state || state.status === "off") return null;
  if (state.status === "reading")
    return { tone: "wait", lead: "Reading your Floor’s look", rest: "your change goes there in a moment" };
  if (state.status === "onFloorSaving") return { tone: "ok", lead: "On your Floor", rest: "saving" };
  if (state.status === "upToDate") return { tone: "ok", lead: "Floor up to date" };
  if (state.status === "unsaved")
    return { tone: "wait", lead: "Not on your Floor yet", rest: "your change waits for Apply" };
  return { tone: "warn", lead: "Live look unavailable", rest: state.reason ?? "The live look is not running." };
}

/** The warning before closing with a look change the Floor has not saved yet, or null when closing is safe. */
export function liveLookCloseWarning(state: { status: string } | null | undefined): string | null {
  if (!state || (state.status !== "onFloorSaving" && state.status !== "unsaved")) return null;
  return "Your look change is not saved on the Floor yet. Close anyway? The saved look is put back.";
}

/** Whether a look change now goes to the live path; false means the Apply/Save path keeps it. */
export function liveLookTakesChanges(state: { status: string } | null | undefined): boolean {
  if (!state) return false;
  return ["reading", "onFloorSaving", "upToDate", "unsaved"].includes(state.status);
}
