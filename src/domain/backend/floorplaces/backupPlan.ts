// Assembles the whole-Floor backup record from what the Floor and the local library reported.
// Empty places are left out; damaged places are kept with their name and bytes; the identity is a
// deterministic content hash so a restore can recognise the same backup after it has moved.

import type {
  BackupDamagedPreset,
  BackupFavourite,
  BackupIr,
  BackupSetting,
  BackupUserDefault,
  FloorBackup,
} from "../../../shared/types/floorFiles";
import type { PresetPlace } from "../../../shared/types/floorPlaces";

export interface BackupPlaceSource {
  place: PresetPlace;
  contentRef: string | null;
}

export interface BackupSetlistSource {
  index: number;
  name: string;
  places: readonly BackupPlaceSource[];
}

export interface BackupSource {
  setlists: readonly BackupSetlistSource[];
  irs: readonly BackupIr[];
  settings: readonly BackupSetting[];
  favourites: readonly BackupFavourite[];
  userDefaults: readonly BackupUserDefault[];
  damaged: readonly BackupDamagedPreset[];
}

/** A small deterministic 64-bit FNV-1a hash, enough to recognise the same backup content. */
function hashText(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}

/** Computes the content identity of a backup record. */
export function backupIdentity(backup: Omit<FloorBackup, "identity">): string {
  const { format: _format, version: _version, ...content } = backup;
  return hashText(JSON.stringify(content));
}

/** Builds one backup record from Floor reads. Empty places are not written into setlists. */
export function buildBackup(source: BackupSource): FloorBackup {
  const damagedAt = new Set(source.damaged.map((entry) => `${entry.setlist}:${entry.number}`));
  const setlists = source.setlists.map((setlist) => ({
    index: setlist.index,
    name: setlist.name,
    presets: setlist.places.flatMap(({ place, contentRef }) => {
      if (place.state !== "valid" || contentRef === null) return [];
      if (damagedAt.has(`${place.setlist}:${place.number}`)) return [];
      return [
        {
          setlist: place.setlist,
          number: place.number,
          name: place.name,
          contentRef,
          ...(place.fingerprint === null ? {} : { fingerprint: place.fingerprint }),
        },
      ];
    }),
  }));
  const withoutIdentity = {
    format: "hxb" as const,
    version: 1,
    setlists,
    irs: [...source.irs],
    settings: [...source.settings],
    favourites: [...source.favourites],
    userDefaults: [...source.userDefaults],
    damaged: [...source.damaged],
  };
  return { ...withoutIdentity, identity: backupIdentity(withoutIdentity) };
}
