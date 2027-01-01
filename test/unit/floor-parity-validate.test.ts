import { describe, expect, it } from "vitest";

import {
  isBackupRequest,
  isPlacesRequest,
  isPresetFileRequest,
} from "../../src/domain/backend/floorplaces/validateActions";

const seen = { setlist: 1, number: 2, name: "Lead", fingerprint: null };

describe("parity action validation", () => {
  it("accepts valid place requests and rejects partial values", () => {
    expect(isPlacesRequest({ what: "read", setlist: 1 })).toBe(true);
    expect(isPlacesRequest({ what: "paste", from: [{ setlist: 1, number: 1 }], to: seen })).toBe(true);
    expect(isPlacesRequest({ what: "saveAs", setlist: 1, number: 2, name: "Lead", seen })).toBe(true);
    expect(isPlacesRequest({ what: "paste", from: [{ setlist: 1 }] })).toBe(false);
    expect(isPlacesRequest({ what: "saveAs", setlist: 1, number: 2, name: "Lead" })).toBe(false);
    expect(isPlacesRequest({ what: "copy", from: [] })).toBe(false);
    expect(isPlacesRequest({ what: "explode" })).toBe(false);
  });

  it("accepts backup and file requests only with complete shapes", () => {
    expect(isBackupRequest({ what: "restore" })).toBe(true);
    expect(isBackupRequest({ what: "delete" })).toBe(false);
    expect(isPresetFileRequest({ what: "importBundle", paths: ["/tmp/a.hlb"] })).toBe(true);
    expect(isPresetFileRequest({ what: "importBundle", paths: [] })).toBe(false);
    expect(isPresetFileRequest({ what: "exportSetlist", seen: { setlist: 1, number: 2 } })).toBe(true);
    expect(isPresetFileRequest({ what: "exportSetlist", seen: { setlist: 1 } })).toBe(false);
  });
});
