// The Floor's Global EQ is settings 190..203 on the settings service (24 read, 25 write), not the
// preset. Ranges, Reset defaults and value checks are the reference editor's (hxhost/geq.py).

export type GeqSettingValue = number | boolean;

export interface GeqSetting {
  number: number;
  lo: number;
  hi: number;
  /** What Reset writes; null when Reset leaves the setting alone. */
  default: GeqSettingValue | null;
  whole?: boolean;
  switch?: boolean;
}

/** The Global EQ's settings: three bands of frequency/Q/gain, low/high cut, level, apply and on. */
export const GEQ_SETTINGS: Readonly<Record<number, GeqSetting>> = {
  190: { number: 190, lo: 20, hi: 500, default: 110 },
  191: { number: 191, lo: 0.1, hi: 10, default: 0.707 },
  192: { number: 192, lo: -12, hi: 12, default: 0 },
  193: { number: 193, lo: 125, hi: 8000, default: 2000 },
  194: { number: 194, lo: 0.1, hi: 10, default: 0.707 },
  195: { number: 195, lo: -12, hi: 12, default: 0 },
  196: { number: 196, lo: 500, hi: 18000, default: 8000 },
  197: { number: 197, lo: 0.1, hi: 10, default: 0.707 },
  198: { number: 198, lo: -12, hi: 12, default: 0 },
  199: { number: 199, lo: 19.9, hi: 1000, default: 19.9 },
  200: { number: 200, lo: 1000, hi: 20100, default: 20100 },
  201: { number: 201, lo: -60, hi: 12, default: 0 },
  202: { number: 202, lo: 1, hi: 3, default: null, whole: true },
  203: { number: 203, lo: 0, hi: 1, default: null, switch: true },
};

/** The Global EQ settings in number order (190..203). */
export const GEQ_SETTING_NUMBERS: readonly number[] = Object.keys(GEQ_SETTINGS).map(Number);

/** The value as it is written (integers stay whole, floats become floats), or null when it does not fit. */
export function fitsGeqValue(number: unknown, value: unknown): GeqSettingValue | null {
  if (typeof number !== "number" || !Number.isInteger(number)) return null;
  const setting = GEQ_SETTINGS[number];
  if (!setting) return null;
  if (setting.switch) return typeof value === "boolean" ? value : null;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (setting.whole && !Number.isInteger(value)) return null;
  if (value < setting.lo || value > setting.hi) return null;
  return value;
}

/** Whether the Floor holds what was written: it keeps floats in 32 bits (close to 1e-5 relative). */
export function sameGeqValue(asked: GeqSettingValue, took: unknown): boolean {
  if (typeof asked === "number" && !Number.isInteger(asked)) {
    if (typeof took !== "number") return false;
    const tolerance = Math.max(1e-5 * Math.abs(asked), 1e-6);
    return Math.abs(took - asked) <= tolerance;
  }
  return took === asked;
}
