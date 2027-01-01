import { describe, expect, it } from "vitest";

import type { LiveSessionService } from "../../src/domain/backend/live";
import type { RestoreUnit } from "../../src/domain/backend/floorplaces/restorePlan";
import { applyFavouriteUnit, favouriteRecordsOf } from "../../src/main/services/floor/LiveBackupFavourites";

/** A tiny session that keeps the Favorites list the way the live favourites action does. */
function fakeSession() {
  const favourites = { list: [] as Array<Record<string, unknown>> };
  const session = {
    state: { favourites },
    /** Applies the import and delete asks the backup port sends. */
    handle: async (request: { name?: string; value?: Record<string, unknown> }) => {
      if (request.name !== "favourites") return [];
      if (request.value?.what === "import") {
        for (const item of request.value.favourites as Array<Record<string, unknown>>) {
          favourites.list.push({ ...item, number: favourites.list.length + 1 });
        }
      }
      if (request.value?.what === "delete") {
        favourites.list = favourites.list.filter((item) => item.name !== request.value?.name);
      }
      return [];
    },
  };
  return { session: session as unknown as LiveSessionService, favourites };
}

/** One favourite restore unit. */
function favouriteUnit(name: string, record: boolean): RestoreUnit {
  return {
    kind: "favourite",
    name,
    expected: record ? null : name,
    target: record ? name : "",
    state: "write",
    ...(record ? { favourite: { name, category: "Amp", symbol: "HD2_AmpTest" } } : { removeFavourite: true }),
  };
}

describe("live favourite backup records", () => {
  it("reads, adds and removes favourites through the session's own actions", async () => {
    const { session, favourites } = fakeSession();
    expect(favouriteRecordsOf(session)).toEqual([]);
    expect(await applyFavouriteUnit(session, favouriteUnit("Saved", true))).toEqual({ state: "confirmed" });
    expect(favouriteRecordsOf(session).map((item) => item.name)).toEqual(["Saved"]);
    expect(favourites.list).toHaveLength(1);
    expect(await applyFavouriteUnit(session, favouriteUnit("Saved", false))).toEqual({ state: "confirmed" });
    expect(favouriteRecordsOf(session)).toEqual([]);
  });
});
