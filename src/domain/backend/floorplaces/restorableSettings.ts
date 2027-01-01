// Which Floor global settings a restore may write, with the kind and range the standalone's table gives.
// A setting that is only set on the Floor, is not the player's, belongs to HX Unbound, or has an unknown
// kind/range is named but never sent.

export type SettingKind = "switch" | "whole" | "number";

export interface RestorableSetting {
  number: number;
  kind: SettingKind;
  lo: number;
  hi: number;
}

/** Builds a range of setting descriptions. */
function range(kind: SettingKind, lo: number, hi: number, numbers: readonly number[]): RestorableSetting[] {
  return numbers.map((number) => ({ number, kind, lo, hi }));
}

/** Global EQ 190..203. */
const EQ: RestorableSetting[] = [
  ...range("number", 20, 500, [190]),
  ...range("number", 0.1, 10, [191]),
  ...range("number", -12, 12, [192]),
  ...range("number", 125, 8000, [193]),
  ...range("number", 0.1, 10, [194]),
  ...range("number", -12, 12, [195]),
  ...range("number", 500, 18000, [196]),
  ...range("number", 0.1, 10, [197]),
  ...range("number", -12, 12, [198]),
  ...range("number", 19.9, 1000, [199]),
  ...range("number", 1000, 20100, [200]),
  ...range("number", -60, 12, [201]),
  ...range("whole", 1, 3, [202]),
  ...range("switch", 0, 1, [203]),
];

const MENU: RestorableSetting[] = [
  ...range("switch", 0, 1, [0, 1, 2, 3, 4, 5, 19, 25, 26, 27, 31, 65]),
  ...range("whole", 0, 1, [6, 67, 68, 69, 70, 73, 102, 103, 104, 117, 126, 127, 128, 136]),
  ...range("whole", 0, 2, [14, 20, 66, 71, 72]),
  ...range("whole", 0, 3, [17]),
  ...range("whole", 0, 7, [18]),
  ...range("whole", 0, 18, [32]),
  ...range("number", 20, 240, [15]),
];

const TUNER: RestorableSetting[] = [
  ...range("whole", 0, 9, [85]),
  ...range("number", 425, 455, [86]),
  ...range("switch", 0, 1, [87]),
  ...range("whole", -25, 25, [88, 89, 90, 91, 92, 93]),
  ...range("whole", 0, 2, [100]),
  ...range("whole", 0, 6, [101]),
  ...range("whole", 0, 1, [133]),
];

const OTHERS: RestorableSetting[] = [
  ...range("whole", 0, 100, [22, 24]),
  ...range("whole", 0, 13, [23]),
  ...range("whole", 0, 8, [30]),
  ...range("whole", 0, 2, [134]),
  ...range("switch", 0, 1, [80, 81]),
  ...range("whole", 0, 1, [84]),
  ...range("switch", 0, 1, [33, 38]),
  ...range("number", -0.1, 10, [35, 36]),
  ...range("whole", 0, 7, [37]),
  ...range("whole", -12, 12, [39, 40, 41, 42, 43, 44]),
  ...range("number", 0, 1, [105, 106, 107, 108, 109, 110]),
];

/** Every setting this editor may write, keyed by the Floor's setting number. */
export const RESTORED_SETTINGS: ReadonlyMap<number, RestorableSetting> = new Map(
  [...EQ, ...MENU, ...TUNER, ...OTHERS].map((setting) => [setting.number, setting]),
);

/** Settings only set on the Floor: phantom power, clocks and routing that could cut off the editor. */
export const ON_THE_FLOOR: ReadonlySet<number> = new Set([
  7, 8, 9, 10, 11, 12, 13, 76, 77, 79, 135, 150, 153, 156, 158, 159, 160, 161, 164,
]);

/** Settings that are not the player's: loaded-preset values, bookkeeping and measurements. */
export const NOT_THE_PLAYERS: ReadonlySet<number> = new Set([
  16,
  ...Array.from({ length: 12 }, (_, index) => 45 + index),
  ...Array.from({ length: 6 }, (_, index) => 111 + index),
  21,
  28,
  29,
  78,
  151,
  152,
  157,
  162,
  163,
]);

/** Settings where HX Unbound keeps its own values (a backup value means something else). */
export const UNBOUND: ReadonlySet<number> = new Set([
  ...Array.from({ length: 7 }, (_, index) => 57 + index),
  74,
  ...Array.from({ length: 8 }, (_, index) => 118 + index),
  ...Array.from({ length: 4 }, (_, index) => 129 + index),
]);

export type SettingDisposition =
  | { write: true; value: number | boolean }
  | {
      write: false;
      disposition: "on-the-floor" | "not-the-players" | "unbound" | "unknown" | "wrong-kind" | "out-of-range";
    };

/** Classifies one setting value; only a known, in-range value of the right kind may be written. */
export function classifySetting(number: number, value: unknown): SettingDisposition {
  if (ON_THE_FLOOR.has(number)) return { write: false, disposition: "on-the-floor" };
  if (NOT_THE_PLAYERS.has(number)) return { write: false, disposition: "not-the-players" };
  if (UNBOUND.has(number)) return { write: false, disposition: "unbound" };
  const setting = RESTORED_SETTINGS.get(number);
  if (!setting) return { write: false, disposition: "unknown" };
  if (setting.kind === "switch")
    return typeof value === "boolean" ? { write: true, value } : { write: false, disposition: "wrong-kind" };
  if (typeof value !== "number" || !Number.isFinite(value)) return { write: false, disposition: "wrong-kind" };
  if (setting.kind === "whole" && !Number.isInteger(value)) return { write: false, disposition: "wrong-kind" };
  if (value < setting.lo || value > setting.hi) return { write: false, disposition: "out-of-range" };
  return { write: true, value: setting.kind === "number" ? Number(value) : value };
}
