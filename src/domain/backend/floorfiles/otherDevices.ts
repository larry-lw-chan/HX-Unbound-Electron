// HX Stomp, HX Stomp XL and HX Effects presets as Helix Floor tones: their ends and topology are made
// the Floor's, their controllers numbered as the Floor's where that is known, and the rest left out
// with a sentence naming what was changed and what was left out. Numbers never seen in a file of
// the device are not translated: the sentence says so (HX Effects) or that a guess was made (XL).

import { isRecord } from "../helix/wireMsgpack";
import { FileProblem } from "./fileProblem";

const MULTI = 1;
const SEND_1_2 = 7;
const FREE = [8, 9, 10, 11, 2, 3, 4, 5];
const MOVED = [1, 6, 7];
const EXT_AMP = [7, 8];
const NAMED = 3;
const PLACES_OF_LANE = 8;
const UNKNOWN = "their numbers there are not known";
const NO_SWITCH = "no footswitch is free";
/** The Floor's controller for footswitch n is FIRST_SWITCH + n. */
const FIRST_SWITCH = 5;
const EXP1 = 1;
const EXP2 = 2;
const SNAPSHOTS = 19;
const INPUTS = ["HD2_AppDSPFlow1Input", "HD2_AppDSPFlow2Input"] as const;
const OUTPUT = "HD2_AppDSPFlowOutput";

interface Device {
  name: string;
  /** {the device's controller number: the Floor's}. */
  sources: Record<number, number>;
  /** Its controller numbers of footswitch 1, 2 ... */
  switches: number[];
  /** Its output number of a send, when it has one. */
  send: number | null;
  extAmp: boolean;
  seen: boolean;
}

const DEVICES: Record<number, Device> = {
  2162693: { name: "HX Effects", sources: {}, switches: [], send: null, extAmp: false, seen: false },
  2162694: {
    name: "HX Stomp",
    sources: { [EXP1]: EXP1, [EXP2]: EXP2, 9: SNAPSHOTS },
    switches: [3, 4, 5, 6, 7],
    send: 6,
    extAmp: true,
    seen: true,
  },
  2162699: {
    name: "HX Stomp XL",
    sources: { [EXP1]: EXP1, [EXP2]: EXP2, 12: SNAPSHOTS },
    switches: [],
    send: 6,
    extAmp: true,
    seen: true,
  },
};

/** The commands of a tone that are named on the Floor's numbers. */
const COMMANDS = [
  ...Array.from({ length: 6 }, (_, at) => `commandInst${at + 1}`),
  ...Array.from({ length: 12 }, (_, at) => `commandFS${at + 1}`),
  "commandExpSwitch",
  ...Array.from({ length: 3 }, (_, at) => `commandExpPedal${at + 1}`),
  "commandVariaxVol",
  "commandVariaxTone",
];

/** True when the device number is an HX Stomp, HX Stomp XL or HX Effects. */
export function isOtherDevice(device: number): boolean {
  return device in DEVICES;
}

/** The tone's block named as the sentence says it: a known end name or the block's model symbol. */
function titleOf(tone: Record<string, unknown>, name: string): string {
  const ends: Record<string, string> = {
    inputA: "the input",
    inputB: "lane B's input",
    outputA: "the output",
    outputB: "lane B's output",
    split: "the split",
    join: "the mixer",
  };
  if (ends[name]) return ends[name];
  const dsp0 = isRecord(tone.dsp0) ? tone.dsp0 : {};
  const block = isRecord(dsp0[name]) ? dsp0[name] : {};
  return typeof block["@model"] === "string" ? block["@model"] : "a block that is gone";
}

/** The controller entries of a tone (the part's `controller`), in place. */
function controllerParts(tone: Record<string, unknown>): Record<string, unknown>[] {
  const controller = isRecord(tone.controller) ? tone.controller : {};
  return Object.keys(controller).map((dsp) => {
    const part = controller[dsp];
    return isRecord(part) ? part : {};
  });
}

/** Reads one end as the Floor's number: a send on lane B becomes Send 1/2, the rest Multi. */
function endNumber(device: Device, changes: string[], name: string, number: number, stereo: boolean): number {
  if (number === 0 || number === MULTI) return number;
  if (name === "outputB" && number === device.send) {
    changes.push(`lane B goes to Send 1/2${stereo ? "" : ", in stereo"}`);
    return SEND_1_2;
  }
  const words: Record<string, string> = {
    inputA: "the input",
    inputB: "lane B's input",
    outputA: "the output",
    outputB: "lane B's output",
  };
  changes.push(`${words[name] ?? name} is Multi`);
  return MULTI;
}

/** Makes the tone's input endpoints the Floor's. */
function translateInputEnds(part: Record<string, unknown>, device: Device, shape: string, changes: string[]): void {
  const inputs: [string, string, boolean][] = [
    ["inputA", INPUTS[0], true],
    ["inputB", INPUTS[1], shape === "ABJ" || shape === "AB"],
  ];
  for (const [name, symbol, used] of inputs) {
    const previous = isRecord(part[name]) ? part[name] : {};
    const entry: Record<string, unknown> = { noiseGate: false, ...previous, "@model": symbol };
    const given = entry["@input"];
    entry["@input"] = used ? endNumber(device, changes, name, typeof given === "number" ? given : 0, true) : 0;
    part[name] = entry;
  }
}

/** Makes the tone's output endpoints the Floor's. */
function translateOutputEnds(part: Record<string, unknown>, device: Device, shape: string, changes: string[]): void {
  const outputs: [string, boolean][] = [
    ["outputA", true],
    ["outputB", shape === "SAB" || shape === "AB"],
  ];
  for (const [name, used] of outputs) {
    const previous = isRecord(part[name]) ? part[name] : {};
    const entry: Record<string, unknown> = { ...previous, "@model": OUTPUT };
    const stereo = entry.Type === undefined ? true : entry.Type !== false;
    delete entry.Type;
    const given = entry["@output"];
    entry["@output"] = used
      ? endNumber(device, changes, name, typeof given === "number" ? given : 0, Boolean(stereo))
      : 0;
    part[name] = entry;
  }
}

/** Makes the ends and topology the Floor's; the device has one path with the Floor's endpoints. */
function translateEnds(tone: Record<string, unknown>, device: Device, changes: string[]): void {
  const part = isRecord(tone.dsp0) ? tone.dsp0 : {};
  const about = isRecord(tone.global) ? tone.global : {};
  const shape = typeof about["@topology0"] === "string" ? about["@topology0"] : "A";
  translateInputEnds(part, device, shape, changes);
  translateOutputEnds(part, device, shape, changes);
  tone.dsp0 = part;
  tone.dsp1 = { outputA: { "@model": OUTPUT, "@output": MULTI } };
  about["@topology1"] = "A";
  about["@cursor_dsp"] = 0;
  tone.global = about;
}

/** Names the values of one controller entry as the sentence says them. */
function valueWords(value: string): string {
  return value.replace(/^@/, "") || "value";
}

/** Records one thing left out, under its reason. */
function leaveNote(left: Map<string, string[]>, what: string, why = UNKNOWN): void {
  const found = left.get(why) ?? [];
  found.push(what);
  left.set(why, found);
}

/** The Floor's controller number for a device controller entry, or undefined when it is left out. */
function controllerSource(device: Device, item: Record<string, unknown>): number | undefined {
  const number = typeof item["@controller"] === "number" ? item["@controller"] : 0;
  if ("@cc" in item) return undefined;
  if ("@fs_label" in item) {
    const at = device.switches.indexOf(number);
    return at >= 0 ? FIRST_SWITCH + at + 1 : undefined;
  }
  return device.sources[number];
}

/** Numbers one controller part's values for the Floor, taking out what has no known number. */
function numberControllerEntry(
  tone: Record<string, unknown>,
  device: Device,
  left: Map<string, string[]>,
  name: string,
  entry: Record<string, unknown>,
): void {
  for (const [value, item] of Object.entries(entry)) {
    if (!isRecord(item)) continue;
    const source = controllerSource(device, item);
    if (source !== undefined) {
      item["@controller"] = source;
      continue;
    }
    delete entry[value];
    const number = typeof item["@controller"] === "number" ? item["@controller"] : 0;
    if (number) leaveNote(left, `what moved ${valueWords(value)} of ${titleOf(tone, name)}`);
  }
}

/** Leaves out the bypasses of a part that hang on a pedal or a CC, naming them. */
function leaveBypasses(
  tone: Record<string, unknown>,
  part: Record<string, unknown>,
  left: Map<string, string[]>,
): void {
  for (const [name, entry] of Object.entries(part)) {
    if (!isRecord(entry)) continue;
    const pedal = "@position" in entry;
    if (pedal || "@cc" in entry) leaveNote(left, `the bypass of ${titleOf(tone, name)}`);
    if (pedal) delete part[name];
  }
}

/** Leaves out an HX Effects preset's Ext Amp commands, which the Floor numbers otherwise. */
function leaveAmpCommands(tone: Record<string, unknown>, left: Map<string, string[]>): void {
  for (const name of COMMANDS) {
    const entry = isRecord(tone[name]) ? tone[name] : null;
    if (entry && typeof entry["@command"] === "number" && EXT_AMP.includes(entry["@command"])) {
      delete tone[name];
      leaveNote(left, "a command for an amp");
    }
  }
}

/** Numbers the controller entries of one controller part. */
function numberControllerPart(
  tone: Record<string, unknown>,
  device: Device,
  left: Map<string, string[]>,
  part: Record<string, unknown>,
): void {
  for (const [name, entry] of Object.entries(part)) {
    if (isRecord(entry)) numberControllerEntry(tone, device, left, name, entry);
  }
}

/** Numbers controllers, bypasses and commands as the Floor's; unknown ones are left out and named. */
function translateNumbers(tone: Record<string, unknown>, device: Device, left: Map<string, string[]>): void {
  for (const part of controllerParts(tone)) numberControllerPart(tone, device, left, part);
  const footswitch = isRecord(tone.footswitch) ? tone.footswitch : {};
  for (const part of Object.values(footswitch)) {
    if (isRecord(part)) leaveBypasses(tone, part, left);
  }
  if (!device.extAmp) leaveAmpCommands(tone, left);
}

/** A "put on another switch" action for a footswitch or controller entry, or a command. */
type Put = (to: number | null) => void;

/** Adds a switch use to the list of what puts something on another switch. */
function addUse(uses: Map<number, Put[]>, number: number, put: Put): void {
  const found = uses.get(number) ?? [];
  found.push(put);
  uses.set(number, found);
}

/** The switch uses of one footswitch part. */
function footswitchPartUses(part: Record<string, unknown>, uses: Map<number, Put[]>): void {
  for (const [name, entry] of Object.entries(part)) {
    if (!isRecord(entry) || !("@fs_label" in entry)) continue;
    const from = typeof entry["@fs_index"] === "number" ? entry["@fs_index"] : 0;
    addUse(uses, from, (to) => {
      if (to !== null) entry["@fs_index"] = to;
      else delete part[name];
    });
  }
}

/** The switch uses of the footswitch entries: their `@fs_index` numbers. */
function footswitchUses(tone: Record<string, unknown>, uses: Map<number, Put[]>): void {
  const footswitch = isRecord(tone.footswitch) ? tone.footswitch : {};
  for (const part of Object.values(footswitch)) {
    if (isRecord(part)) footswitchPartUses(part, uses);
  }
}

/** The switch uses of one controller entry's values. */
function controllerEntryUses(entry: Record<string, unknown>, uses: Map<number, Put[]>): void {
  for (const [value, item] of Object.entries(entry)) {
    if (!isRecord(item) || !("@fs_label" in item)) continue;
    const number = typeof item["@controller"] === "number" ? item["@controller"] : 0;
    addUse(uses, number - FIRST_SWITCH, (to) => {
      if (to !== null) item["@controller"] = FIRST_SWITCH + to;
      else delete entry[value];
    });
  }
}

/** The switch uses of one controller part's entries. */
function controllerPartUses(part: Record<string, unknown>, uses: Map<number, Put[]>): void {
  for (const entry of Object.values(part)) {
    if (isRecord(entry)) controllerEntryUses(entry, uses);
  }
}

/** The switch uses of the controller entries: their `@controller` numbers. */
function controllerUses(tone: Record<string, unknown>, uses: Map<number, Put[]>): void {
  for (const part of controllerParts(tone)) controllerPartUses(part, uses);
}

/** The switch uses of the `commandFSn` commands. */
function commandUses(tone: Record<string, unknown>, uses: Map<number, Put[]>): void {
  for (let number = 1; number <= 12; number += 1) {
    const name = `commandFS${number}`;
    const entry = isRecord(tone[name]) ? tone[name] : null;
    if (!entry || !entry["@command"]) continue;
    addUse(uses, number, (to) => {
      const found = tone[name];
      if (to !== null) tone[`commandFS${to}`] = found;
      delete tone[name];
    });
  }
}

/** Moves what switches 1, 6 and 7 did to free switches; says what could not be moved. */
function translateSwitches(
  tone: Record<string, unknown>,
  device: Device,
  left: Map<string, string[]>,
  changes: string[],
): boolean {
  const uses = new Map<number, Put[]>();
  footswitchUses(tone, uses);
  controllerUses(tone, uses);
  commandUses(tone, uses);
  for (const number of [...uses.keys()].sort((a, b) => a - b)) {
    if (FREE.includes(number)) continue;
    const to = MOVED.includes(number) ? (FREE.find((free) => !uses.has(free)) ?? null) : null;
    for (const put of uses.get(number) ?? []) put(to);
    if (to !== null) {
      uses.set(to, uses.get(number) ?? []);
      changes.push(`footswitch ${number} is now footswitch ${to}`);
    } else leaveNote(left, `what footswitch ${number} did`, MOVED.includes(number) ? NO_SWITCH : UNKNOWN);
  }
  return uses.size > 0 && !device.seen;
}

/** Says whether a Variax is tuned by this preset, then drops the preset's Variax settings. */
function translateVariax(tone: Record<string, unknown>, changes: string[]): void {
  const global = isRecord(tone.global) ? tone.global : {};
  const variax = isRecord(tone.variax) ? tone.variax : {};
  const held = { ...global, ...variax };
  const checks = ["@variax_model", ...Array.from({ length: 6 }, (_, at) => `@variax_str${at + 1}tuning`)];
  if (checks.some((name) => Boolean(held[name]))) changes.push("the Variax settings are those of a new preset");
  delete tone.variax;
}

/** The one sentence a translated preset is imported with. */
function sentence(device: Device, changes: string[], left: Map<string, string[]>, guessed: boolean): string {
  const parts: string[] = [];
  if (changes.length) parts.push(`changed: ${changes.join(", ")}`);
  if (guessed) parts.push("look at its footswitches: their numbers were never checked");
  for (const [why, found] of left) {
    const more = found.length > NAMED ? ` and ${found.length - NAMED} more` : "";
    parts.push(`left out, because ${why}: ${found.slice(0, NAMED).join(", ")}${more}`);
  }
  return `made on an ${device.name}${parts.length ? `; ${parts.join("; ")}` : ", and nothing in it had to be changed"}.`;
}

/** Reads an HX Stomp, HX Stomp XL or HX Effects tone as the Floor's; throws FileProblem on a refusal. */
export function translateOtherDevice(
  tone: unknown,
  deviceNumber: number,
): { tone: Record<string, unknown>; note: string } {
  const device = DEVICES[deviceNumber];
  if (!device) throw new FileProblem("This preset is not of an HX Stomp, HX Stomp XL or HX Effects.");
  if (!isRecord(tone)) throw new FileProblem("the preset in the file is damaged");
  const copy = structuredClone(tone) as Record<string, unknown>;
  const dsp1 = isRecord(copy.dsp1) ? copy.dsp1 : {};
  if (Object.keys(dsp1).some((name) => name.startsWith("block")))
    throw new FileProblem(`it has blocks on a second path, which an ${device.name} does not have`);
  const dsp0 = isRecord(copy.dsp0) ? copy.dsp0 : {};
  const tooFar = Object.entries(dsp0).some(
    ([name, entry]) =>
      name.startsWith("block") &&
      isRecord(entry) &&
      typeof entry["@position"] === "number" &&
      entry["@position"] >= PLACES_OF_LANE,
  );
  if (tooFar)
    throw new FileProblem("it has a block at the ninth place of its path, and a path of a Helix Floor has eight");
  const changes: string[] = [];
  const left = new Map<string, string[]>();
  translateEnds(copy, device, changes);
  translateNumbers(copy, device, left);
  const guessed = translateSwitches(copy, device, left, changes);
  translateVariax(copy, changes);
  return { tone: copy, note: sentence(device, changes, left, guessed) };
}
