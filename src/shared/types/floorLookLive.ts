// Shared DTOs for the live look (changes shown on the Floor at once) and the embedded TONE3000 view.

export type LookStateStatus = "off" | "reading" | "onFloorSaving" | "upToDate" | "unsaved" | "unavailable";

export type BridgeCapability = "available" | "no-bridge-port" | "busy" | "lost";

/** The look record, its saved and live states, and whether the bridge can carry live changes. */
export interface LookState {
  record: unknown;
  saved: unknown;
  live: unknown;
  status: LookStateStatus;
  bridge: BridgeCapability;
  reason?: string;
}

export interface ToneViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The in-app TONE3000 session: the picked tone and what the block preview is doing. */
export interface ToneLink {
  toneId: string;
  name: string;
  author?: string;
  view: ToneViewBounds | null;
  preview: { blockId?: string; playing: boolean } | null;
  picked: boolean;
}

export interface ToneViewState {
  open: boolean;
  bounds: ToneViewBounds | null;
  title?: string;
}
