// Preset ends: the preset's own tone settings HX Edit shows at the inputs and outputs — input
// impedance (30), input pad (134), Powercab select/mode/voicing (380/252/253), DT select (381),
// the Variax settings (45..56, 111..116), the chosen Powercab part (254/266/278 + 0..9) and the
// chosen DT part (326/335/344 + 0..8) of the tone global section (5). The Floor's own switches
// 33/250/324 say whether the preset's values count; read from the editor channel when it exists.

import type { ServerMessage } from "../../../shared/protocol/messages";
import type { PresetEnds } from "../../../shared/types/floorAux";
import { isRecord } from "../catalog/catalogRecord";
import { asMap, type WireMap } from "../helix/wireMsgpack";
import { CMD_READ_SETTING, K_SETTING_ID, K_VALUE } from "../usb/constants";
import { isUsbMap, mapGet, usbMap } from "../usb/types";
import type { LiveHost } from "./liveTypes";

/** The tone global section's ends, by name, with their setting numbers. */
const GLOBAL_ENDS = {
  inputZ: 30,
  inputPad: 134,
  powercab: 380,
  dt: 381,
  powercabMode: 252,
  powercabVoicing: 253,
} as const;

type GlobalEnd = keyof typeof GLOBAL_ENDS;

/** The Variax settings' numbers by name. */
const VARIAX: readonly (readonly [string, number])[] = [
  ["model", 45],
  ["volumeknob", 46],
  ["toneknob", 47],
  ["lockctrls", 48],
  ["customtuning", 49],
  ...["str1tuning", "str2tuning", "str3tuning", "str4tuning", "str5tuning", "str6tuning"].map(
    (name, at) => [name, 50 + at] as const,
  ),
  ["magmode", 56],
  ...["str1level", "str2level", "str3level", "str4level", "str5level", "str6level"].map(
    (name, at) => [name, 111 + at] as const,
  ),
];

/** A multi-part end: the setting names in order and the first number of each part. */
interface Parts {
  names: readonly string[];
  bases: readonly number[];
}

/** The Powercab parts: powercab0, powercab1 and powercabdual. */
const POWERCAB: Parts = {
  names: ["speaker", "mic", "distance", "userir", "lowcut", "hicut", "flatlevel", "speakerlevel", "irlevel", "color"],
  bases: [254, 266, 278],
};

/** The DT parts: dt0, dt1 and dtdual. */
const DT: Parts = {
  names: [
    "channel",
    "topology",
    "poweramp",
    "tubeconfig",
    "reverb",
    "revmix",
    "12ax7boost",
    "feedbackcap",
    "bplusvoltage",
  ],
  bases: [326, 335, 344],
};

/** The Floor's own switches that say whether the preset's ends count. */
const GATES = { variax: 33, powercab: 250, dt: 324 } as const;

/** A finite number from the blob, else null. */
function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** True for one of the global end names. */
function isGlobalEnd(name: unknown): name is GlobalEnd {
  return typeof name === "string" && name in GLOBAL_ENDS;
}

/** The part base chosen by a select value (0, 1 or 2), or null for anything else. */
function baseOf(select: number | null, bases: readonly number[]): number | null {
  return select !== null && select >= 0 && select < bases.length ? (bases[select] ?? null) : null;
}

/** The numbered values of one part, by name, for the names the blob holds. */
function partValues(global: WireMap, base: number, names: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  names.forEach((name, at) => {
    const value = numberOrNull(global.get(base + at));
    if (value !== null) out[name] = value;
  });
  return out;
}

/** Reads the Variax settings the blob holds as numbers or booleans. */
function variaxValues(global: WireMap): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  for (const [name, number] of VARIAX) {
    const value = global.get(number);
    if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) out[name] = value;
  }
  return out;
}

/** Reads one Floor setting over the raw editor channel; null when the channel or answer is absent. */
function readGate(host: LiveHost, number: number): number | null {
  try {
    const reply = host.editor.editor?.request(CMD_READ_SETTING, usbMap([[K_SETTING_ID, number]]));
    if (!isUsbMap(reply)) return null;
    return numberOrNull(mapGet(reply, K_VALUE));
  } catch {
    return null;
  }
}

/** Reads the three Floor switches that gate the preset's ends. */
function readGates(host: LiveHost): PresetEnds["gates"] {
  const variax = readGate(host, GATES.variax);
  return {
    variax: variax === null ? null : variax !== 0,
    powercab: readGate(host, GATES.powercab),
    dt: readGate(host, GATES.dt),
  };
}

/** Reads the preset's ends from the blob and the gate switches. */
function presetEnds(host: LiveHost): PresetEnds {
  const global = asMap(host.sections.get(5)) ?? new Map<unknown, unknown>();
  const inputZ = numberOrNull(global.get(GLOBAL_ENDS.inputZ));
  const inputPad = numberOrNull(global.get(GLOBAL_ENDS.inputPad));
  const powercab = numberOrNull(global.get(GLOBAL_ENDS.powercab));
  const dt = numberOrNull(global.get(GLOBAL_ENDS.dt));
  const powercabBase = baseOf(powercab, POWERCAB.bases);
  const dtBase = baseOf(dt, DT.bases);
  return {
    inputZ,
    inputPad,
    powercab,
    dt,
    powercabMode: numberOrNull(global.get(GLOBAL_ENDS.powercabMode)),
    powercabVoicing: numberOrNull(global.get(GLOBAL_ENDS.powercabVoicing)),
    variax: variaxValues(global),
    powercabPart: powercabBase === null ? null : partValues(global, powercabBase, POWERCAB.names),
    dtPart: dtBase === null ? null : partValues(global, dtBase, DT.names),
    gates: readGates(host),
  };
}

/** The setting number of one named part end (variax, powercab or dt) for the selected part, or null. */
function partNumber(global: WireMap, tab: string, name: string): number | null {
  if (tab === "variax") return VARIAX.find(([known]) => known === name)?.[1] ?? null;
  const parts = tab === "powercab" ? POWERCAB : tab === "dt" ? DT : null;
  if (!parts) return null;
  const select = tab === "powercab" ? GLOBAL_ENDS.powercab : GLOBAL_ENDS.dt;
  const base = baseOf(numberOrNull(global.get(select)), parts.bases);
  const at = parts.names.indexOf(name);
  return base !== null && at >= 0 ? base + at : null;
}

/** Sets one global end in the edit buffer as one undo step. */
function setGlobalEnd(
  host: LiveHost,
  global: WireMap,
  previous: Uint8Array,
  field: GlobalEnd,
  value: unknown,
): ServerMessage[] {
  if (typeof value !== "number" || !Number.isFinite(value))
    return host.notice("That preset-ends value must be a number.");
  global.set(GLOBAL_ENDS[field], value);
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Sets one part end in the edit buffer as one undo step. */
function setPartEnd(
  host: LiveHost,
  global: WireMap,
  previous: Uint8Array,
  request: Record<string, unknown>,
): ServerMessage[] {
  const tab = typeof request.tab === "string" ? request.tab : "";
  const name = typeof request.name === "string" ? request.name : "";
  const number = partNumber(global, tab, name);
  if (number === null) return host.notice("That is not a preset-ends field.");
  if (typeof request.value !== "number" && typeof request.value !== "boolean")
    return host.notice("That preset-ends value must be a number.");
  global.set(number, request.value);
  host.commitBlob(previous);
  host.refresh();
  return host.messages();
}

/** Answers the ends actions: read the preset's ends, or set one end in the edit buffer. */
export function endsAction(host: LiveHost, value: unknown): ServerMessage[] {
  if (!isRecord(value) || typeof value.what !== "string") return host.notice("Unknown preset-ends action.");
  if (value.what === "read") return [{ type: "ends", ends: presetEnds(host) }];
  if (value.what !== "set") return host.notice("Unknown preset-ends action.");
  const global = asMap(host.sections.get(5));
  if (!global) return host.notice("The unit’s preset has no global section.");
  const previous = host.blob;
  if (isGlobalEnd(value.field)) return setGlobalEnd(host, global, previous, value.field, value.value);
  if (value.field !== undefined) return host.notice("That is not a preset-ends field.");
  return setPartEnd(host, global, previous, value);
}
