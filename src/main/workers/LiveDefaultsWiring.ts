// Wires the PC's per-model user-defaults store into a live session: the defaults action family uses
// it as its port, and the whole-Floor backup carries its records.

import { join } from "node:path";

import type { LiveSessionService } from "../../domain/backend/live";
import { UserDefaultsStore } from "../services/floor/UserDefaultsStore";

/** Opens the user-defaults store and gives it to the session's defaults ask family. */
export async function openLiveDefaults(session: LiveSessionService, dataFolder: string): Promise<UserDefaultsStore> {
  const store = new UserDefaultsStore(join(dataFolder, "model-defaults.json"));
  await store.load();
  session.ports.defaults = {
    get: (key) => store.get(key),
    save: (key, values) => store.save(key, values),
    forget: async (key) => {
      await store.forget(key);
    },
    list: () => store.list(),
  };
  return store;
}
