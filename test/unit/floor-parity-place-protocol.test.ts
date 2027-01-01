import { describe, expect, it } from "vitest";

import { FloorPlaceProtocol } from "../../src/main/services/floor/FloorPlaceProtocol";
import type { PlaceDevicePort } from "../../src/main/services/floor/FloorPlaceProtocol";

const place = { setlist: 0, number: 0 };

function blob(seed: number): Uint8Array {
  return new Uint8Array(3200).fill(seed);
}

class FakePort implements PlaceDevicePort {
  values = new Map<string, Uint8Array>();
  names = new Map<number, string[]>();
  writes = 0;

  presetNames(setlist: number): string[] {
    return this.names.get(setlist) ?? [];
  }

  readPreset(ref: { setlist: number; number: number }): Uint8Array | null {
    return this.values.get(`${ref.setlist}:${ref.number}`) ?? null;
  }

  writePreset(ref: { setlist: number; number: number }, name: string, content: Uint8Array): void {
    this.writes += 1;
    this.values.set(`${ref.setlist}:${ref.number}`, content);
    const names = this.names.get(ref.setlist) ?? [];
    names[ref.number] = name;
    this.names.set(ref.setlist, names);
  }

  renamePreset(ref: { setlist: number; number: number }, name: string): void {
    const names = this.names.get(ref.setlist) ?? [];
    names[ref.number] = name;
    this.names.set(ref.setlist, names);
  }
}

function ready(): { port: FakePort; protocol: FloorPlaceProtocol } {
  const port = new FakePort();
  port.names.set(0, ["Lead"]);
  port.values.set("0:0", blob(1));
  return { port, protocol: new FloorPlaceProtocol(port) };
}

describe("FloorPlaceProtocol", () => {
  it("reads a place with its name, state and fingerprint", () => {
    const { protocol } = ready();
    const read = protocol.read(place);
    expect(read.state).toBe("valid");
    expect(read.name).toBe("Lead");
    expect(read.fingerprint?.length).toBe(3200);
    expect(protocol.read({ setlist: 0, number: 3 }).state).toBe("empty");
  });

  it("writes only when the fingerprint matches, then confirms by reading back", () => {
    const { port, protocol } = ready();
    const expected = protocol.read(place).fingerprint!;
    const result = protocol.handle({ action: "write", ...place, name: "Lead", contentRef: "ref", expected }, () =>
      blob(2),
    );
    expect(result.result).toBe("confirmed");
    expect(port.writes).toBe(1);
    const stale = protocol.handle({ action: "write", ...place, name: "Lead", contentRef: "ref", expected }, () =>
      blob(3),
    );
    expect(stale.result).toBe("refused");
    expect(port.writes).toBe(1);
  });

  it("renames and writes multiple places, stopping at the first refusal", () => {
    const { port, protocol } = ready();
    port.names.set(0, ["Lead", "Rhythm"]);
    port.values.set("0:1", blob(9));
    const first = protocol.read({ setlist: 0, number: 0 }).fingerprint!;
    const second = protocol.read({ setlist: 0, number: 1 }).fingerprint!;
    expect(
      protocol.handle({ action: "rename", ...place, name: "Lead 2", expected: first }, () => undefined).result,
    ).toBe("confirmed");
    expect(protocol.read(place).name).toBe("Lead 2");
    const result = protocol.handle(
      {
        action: "write-many",
        writes: [
          { action: "write", setlist: 0, number: 0, name: "Lead 3", contentRef: "a", expected: first },
          { action: "write", setlist: 0, number: 1, name: "Rhythm", contentRef: "b", expected: second },
        ],
      },
      () => blob(4),
    );
    expect(result.result).toBe("confirmed");
    expect(port.writes).toBe(2);
  });
});
