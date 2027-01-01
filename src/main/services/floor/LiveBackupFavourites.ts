// Live Favorites support for the backup floor port: read the session's Favorites list as backup
// records, and add, remove and verify one favourite through the session's own favourites asks.

import type { BackupFavourite } from "../../../shared/types/floorFiles";
import type { RestoreUnit } from "../../../domain/backend/floorplaces/restorePlan";
import type { LiveSessionService } from "../../../domain/backend/live";
import type { RestoreUnitOutcome } from "./RestoreJob";

/** True for one object record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The session's current Favorites list as whole backup records. */
export function favouriteRecordsOf(session: LiveSessionService): BackupFavourite[] {
  const favourites = (session.state as unknown as { favourites?: { list?: unknown } }).favourites;
  const list = favourites && Array.isArray(favourites.list) ? favourites.list : [];
  return list
    .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.name === "string")
    .map((item) => ({ ...item }) as unknown as BackupFavourite);
}

/** Applies one restore favourite unit through the live Favorites action and reads the list back. */
export async function applyFavouriteUnit(session: LiveSessionService, unit: RestoreUnit): Promise<RestoreUnitOutcome> {
  const list = favouriteRecordsOf(session);
  if (unit.removeFavourite) {
    const found = list.find((item) => item.name === unit.name);
    if (!found) return { state: "unchanged" };
    await session.handle({ name: "favourites", value: { what: "delete", number: found.number, name: unit.name } });
    return favouriteRecordsOf(session).some((item) => item.name === unit.name)
      ? { state: "failed", reason: "the favourite is still in the list" }
      : { state: "confirmed" };
  }
  if (!unit.favourite) return { state: "skipped", reason: "the backup has no favourite record" };
  if (list.some((item) => item.name === unit.name)) return { state: "unchanged" };
  await session.handle({ name: "favourites", value: { what: "import", favourites: [unit.favourite] } });
  return favouriteRecordsOf(session).some((item) => item.name === unit.name)
    ? { state: "confirmed" }
    : { state: "failed", reason: "the favourite was not added" };
}
