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

/** The preset's own ends: input impedance (30), input pad (134), Powercab (380/252/253) and DT (381). */
export interface PresetEnds {
  inputZ: number | null;
  inputPad: number | null;
  powercab: number | null;
  dt: number | null;
  powercabMode: number | null;
  powercabVoicing: number | null;
  /** The Variax settings (45..56, 111..116) by name, as the blob holds them. */
  variax: Record<string, number | boolean>;
  /** The chosen Powercab part's settings (254/266/278 + 0..9) by name; null when Powercab Select is unknown. */
  powercabPart: Record<string, number> | null;
  /** The chosen DT part's settings (326/335/344 + 0..8) by name; null when DT Select is unknown. */
  dtPart: Record<string, number> | null;
  /** The Floor's own switches 33/250/324: whether the preset's values count (null: not read). */
  gates: { variax: boolean | null; powercab: number | null; dt: number | null };
}
