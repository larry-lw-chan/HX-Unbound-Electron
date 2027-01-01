// Shared DTOs for the standalone editor's auxiliary tools: Command Center, Favorites and Global EQ.

import type { PlaceRef } from "./floorPlaces";

export interface Favourite {
  number: number;
  name: string;
  category?: string;
  symbol?: string;
  form?: string;
  block?: Record<string, unknown>;
  origin?: "floor" | "fav" | "backup" | "json";
}

export interface FavouritesIrs {
  slot: number;
  name: string;
}

export interface FavouritesView {
  list: Favourite[];
  /** The block the page showed when a favourite was saved. */
  block: Record<string, unknown> | null;
  place: PlaceRef | null;
  by: string;
  irs: FavouritesIrs[];
  copied: string | null;
}

export interface CommandCenterValue {
  number: number;
  name: string;
  value?: number | string;
  lo: number | null;
  hi: number | null;
}

export interface CommandCenterPosition {
  index: number;
  source: number;
  name?: string;
  group?: string;
  type: number;
  typeName?: string;
  value?: number | string;
  values?: CommandCenterValue[];
  readOnly?: boolean;
  label?: string;
  colour?: string;
}

export interface CommandCenterView {
  connected: boolean;
  preset: string;
  sources: CommandCenterPosition[];
  types: Record<string, unknown>;
  colors: string[];
  labelLongest: number;
  copiedAll: boolean;
}

export interface GlobalEqState {
  on: boolean;
  midGain: number;
  midGainMost: number;
  values: number[];
}
