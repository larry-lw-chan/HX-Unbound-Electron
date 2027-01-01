// The aux Floor protocol: the Global EQ's settings 190..203 over the settings service
// (Ed.READ_SETTING 0x18 / Ed.WRITE_SETTING 0x19) on the session's own editor channel.

import { CMD_READ_SETTING, CMD_WRITE_SETTING, K_SETTING_ID, K_VALUE } from "../../../domain/backend/usb/constants";
import { isUsbMap, mapGet, usbMap } from "../../../domain/backend/usb/types";
import {
  fitsGeqValue,
  GEQ_SETTINGS,
  GEQ_SETTING_NUMBERS,
  sameGeqValue,
  type GeqSettingValue,
} from "../../../domain/backend/flooraux/geqSettings";

/** The editor service channel the session owns; never a second connection. */
export interface AuxSettingChannel {
  request(command: number, body: unknown): unknown;
}

export type GeqWriteOutcome =
  { ok: true; value: GeqSettingValue } | { ok: false; outcome: "refused" | "unknown"; reason: string };

const NOT_FIT = "That does not fit here. Nothing was changed.";
const NOT_TAKEN = "The Floor did not take this value.";
const NO_READING = "The Floor returned no readable Global EQ answer.";

/** Reads the held value of one Global EQ setting (190..203) as a number. */
function readWord(channel: AuxSettingChannel, number: number): number {
  const reply = channel.request(CMD_READ_SETTING, usbMap([[K_SETTING_ID, number]]));
  if (!isUsbMap(reply)) throw new Error(NO_READING);
  const echoed = mapGet(reply, K_SETTING_ID);
  if (echoed !== undefined && echoed !== number)
    throw new Error(`The Floor returned a value for another setting ${echoed}.`);
  const value = mapGet(reply, K_VALUE);
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(NO_READING);
  return value;
}

/** Reads settings 190..203, the bypass turned into a boolean. */
export function readGeqSettings(channel: AuxSettingChannel): Record<number, GeqSettingValue> {
  const values: Record<number, GeqSettingValue> = {};
  for (const number of GEQ_SETTING_NUMBERS) {
    const word = readWord(channel, number);
    values[number] = GEQ_SETTINGS[number]?.switch ? word !== 0 : word;
  }
  return values;
}

/** Writes one Global EQ setting after its range check and reads it back to compare. */
export function writeGeqSetting(channel: AuxSettingChannel, number: unknown, value: unknown): GeqWriteOutcome {
  const fitting = fitsGeqValue(number, value);
  if (fitting === null) return { ok: false, outcome: "refused", reason: NOT_FIT };
  const id = number as number;
  const switchSetting = GEQ_SETTINGS[id]?.switch === true;
  try {
    channel.request(
      CMD_WRITE_SETTING,
      usbMap([
        [K_SETTING_ID, id],
        [K_VALUE, fitting === true ? 1 : fitting === false ? 0 : fitting],
      ]),
    );
    const took = readWord(channel, id);
    const held: GeqSettingValue = switchSetting ? took !== 0 : took;
    return sameGeqValue(fitting, held)
      ? { ok: true, value: fitting }
      : { ok: false, outcome: "refused", reason: NOT_TAKEN };
  } catch {
    return { ok: false, outcome: "unknown", reason: NOT_TAKEN };
  }
}

/** Reset writes the defaults of 190..201 and leaves apply EQ and on. */
export function resetGeqSettings(channel: AuxSettingChannel): GeqWriteOutcome[] {
  const outcomes: GeqWriteOutcome[] = [];
  for (const number of GEQ_SETTING_NUMBERS) {
    const fallback = GEQ_SETTINGS[number]?.default;
    if (fallback === null || fallback === undefined) continue;
    outcomes.push(writeGeqSetting(channel, number, fallback));
  }
  return outcomes;
}
