// Real gear names: maps HX Edit model symbols to the real amplifier, pedal and cab names the
// Floor firmware shows (the reference real_names.csv) and to the Floor firmware's own names.
// The "real" name choice shows the real name when one is known; "helix" keeps HX Edit's name.

import { REAL_GEAR_ROWS } from "./realGearNamesData";

export interface RealGearName {
  /** The name the HX Unbound Floor firmware shows for the model. */
  floor: string;
  /** The real gear's name, as the real-gear setting shows it. */
  real: string;
}

/** Parses the generated rows into the symbol -> names table. */
function parseRows(rows: readonly string[]): Readonly<Record<string, RealGearName>> {
  const names: Record<string, RealGearName> = {};
  for (const row of rows) {
    const [symbol, floor, real] = row.split("\t");
    if (symbol && floor && real) names[symbol] = { floor, real };
  }
  return names;
}

export const REAL_GEAR_NAMES: Readonly<Record<string, RealGearName>> = parseRows(REAL_GEAR_ROWS);

/** The real gear name of a model symbol, or null when the mapping does not know it. */
export function realGearName(symbol: string | undefined): string | null {
  if (!symbol) return null;
  return REAL_GEAR_NAMES[symbol]?.real ?? null;
}

/** The Floor firmware's own name of a model symbol, or null when the mapping does not know it. */
export function floorGearName(symbol: string | undefined): string | null {
  if (!symbol) return null;
  return REAL_GEAR_NAMES[symbol]?.floor ?? null;
}

/** The name to show for a model: the real gear name with the "real" choice, else HX Edit's own name. */
export function gearDisplayName(symbol: string | undefined, helixName: string, choice: "helix" | "real"): string {
  if (choice !== "real") return helixName;
  return realGearName(symbol) ?? helixName;
}

/** Whether a settings record asks for the real gear names (the reference "realNames" choice). */
export function realGearNamesChosen(settings: unknown): boolean {
  return typeof settings === "object" && settings !== null && (settings as { realNames?: unknown }).realNames === true;
}
