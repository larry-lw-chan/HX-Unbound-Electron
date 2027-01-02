// Read the Floor's whole global-settings answer (editor command 0x55) and turn its named stock rows
// into the same SettingsRow shape the Unbound table uses. The names, words and changeability come from
// the standalone editor's floor_settings_list.json, which was built from HX Edit's own settings list.

import type { SettingsRow } from "../../../shared/types/floorSettings";
import raw from "./floorSettingsList.json";
import { decodeUsbMessagePack } from "../usb/msgpackDecode";
import { isUsbMap, type UsbValue } from "../usb/types";

type Words = readonly (readonly [number, string])[];

interface ListedSetting {
  id: number;
  group: number;
  name: string;
  category: string;
  page: string;
  default: number;
  words?: Words;
  type?: "int" | "bool" | "float";
  change?: boolean;
  range?: [number, number];
  ours?: boolean;
  unit?: string;
  number?: boolean;
}

/** The settings the stock/Unbound page lists, in the standalone's order. */
const LISTED = (raw as { settings: ListedSetting[] }).settings;

/** The values of one all-settings answer, by setting group and number. */
export type GlobalSettingsValues = ReadonlyMap<number, ReadonlyMap<number, unknown>>;

/** Decodes the MessagePack inside the 0x55 result, or null for another answer. */
function decodeGroups(reply: unknown): UsbValue | null {
  if (!(reply instanceof Uint8Array)) return null;
  try {
    return decodeUsbMessagePack(reply);
  } catch {
    return null;
  }
}

/** Reads one entry map's numeric keys into a plain value map. */
function entryValues(entry: UsbValue): Map<number, unknown> {
  const values = new Map<number, unknown>();
  if (!isUsbMap(entry)) return values;
  for (const [key, value] of entry) if (typeof key === "number") values.set(key, value);
  return values;
}

/** Reads one group's list of entry maps into number -> value. */
function groupValues(entries: UsbValue): Map<number, unknown> | null {
  if (!Array.isArray(entries)) return null;
  const values = new Map<number, unknown>();
  for (const entry of entries) for (const [key, value] of entryValues(entry)) values.set(key, value);
  return values;
}

/** Reads the MessagePack inside the 0x55 result into group -> number -> value. */
export function readGlobalSettingsValue(reply: unknown): GlobalSettingsValues | null {
  const decoded = decodeGroups(reply);
  if (!isUsbMap(decoded)) return null;
  const groups = new Map<number, Map<number, unknown>>();
  for (const [key, entries] of decoded) {
    if (typeof key !== "number" || !Array.isArray(entries)) continue;
    const values = groupValues(entries);
    if (!values) continue;
    groups.set(key, values);
  }
  return groups;
}

/** The page's numeric comparison: booleans are 0/1, floats compare within the input's 32-bit noise. */
function sameValue(left: unknown, right: unknown): boolean {
  const one = typeof left === "boolean" ? Number(left) : left;
  const two = typeof right === "boolean" ? Number(right) : right;
  if (typeof one !== "number" || typeof two !== "number") return one === two;
  return Math.abs(one - two) < 1e-3;
}

/** The value as the page's choices use it: a bool row's words are 0/1 while the Floor sends true/false. */
function choiceValue(row: ListedSetting, value: number): number | boolean {
  return row.type === "bool" ? value !== 0 : value;
}

/** Finds the word a value has in the row's choices. */
function wordFor(row: ListedSetting, value: number): string | undefined {
  for (const [known, word] of row.words ?? []) if (sameValue(known, value)) return word;
  return undefined;
}

/** The row's value in the Floor's own words, or as a rounded number with its unit. */
function displayValue(row: ListedSetting, value: unknown): string {
  if (typeof value !== "number" && typeof value !== "boolean") return String(value);
  const word = wordFor(row, Number(value));
  if (word !== undefined) return word;
  const number = Number(value);
  const rounded = Number.isInteger(number) ? String(number) : String(Number(number.toFixed(2)));
  return row.unit ? `${rounded} ${row.unit}` : rounded;
}

/** Builds one stock/Unbound row, leaving a missing answer missing instead of guessing a default. */
function listedRow(row: ListedSetting, index: number, values: GlobalSettingsValues): SettingsRow {
  const value = values.get(row.group)?.get(row.id);
  const words = row.words ?? [];
  const choices = words.map(([number]) => choiceValue(row, number));
  const labels = words.map(([, word]) => word);
  const defaultValue = choiceValue(row, row.default);
  const writable = value !== undefined && row.change === true && words.length > 0;
  return {
    identifier: String(row.id),
    group: row.category,
    page: row.page,
    order: index,
    label: row.name,
    rawValue: value,
    displayValue: value === undefined ? "—" : displayValue(row, value),
    defaultValue,
    changed: value !== undefined && !sameValue(value, defaultValue),
    permission: value === undefined ? "missing" : writable ? "writable-choice" : "read-only",
    ...(words.length > 0 ? { choices, choiceLabels: labels } : {}),
  };
}

/** The stock and standalone-named settings currently shown in the Floor answers. */
export function globalSettingsRows(values: GlobalSettingsValues): SettingsRow[] {
  return LISTED.filter((row) => row.ours !== true).map((row, index) => listedRow(row, index, values));
}
