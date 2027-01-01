import { describe, expect, it } from "vitest";

import { decodeHxbContainer, encodeHxbContainer } from "../../src/domain/backend/floorfiles/hxb";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function part(tag: string, text: string): { tag: string; data: Uint8Array } {
  return { tag, data: encoder.encode(text) };
}

describe("HXB container codec", () => {
  it("round-trips a header, packed JSON parts, a plain names part and an IR", async () => {
    const parts = [
      { tag: "HXDI", data: new Uint8Array(24) },
      part("GLOB", '{"System":{"A":1}}'),
      { tag: "I000", data: new Uint8Array([1, 2, 3, 4]) },
      part("SLNM", "Setlist 1\0Setlist 2\0"),
      part("SL00", '{"schema":"L6Setlist","data":{"name":"Setlist 1"}}'),
      part("SL01", '{"schema":"L6Setlist","data":{"name":"Setlist 2"}}'),
    ];
    const bytes = await encodeHxbContainer({ made: 1_700_000_000, parts });
    expect(decoder.decode(bytes.slice(0, 4))).toBe("AF6L");
    const decoded = await decodeHxbContainer(bytes);
    expect(decoded.made).toBe(1_700_000_000);
    expect(decoded.parts.map((entry) => entry.tag)).toEqual(parts.map((entry) => entry.tag));
    for (const [index, source] of parts.entries()) {
      if (source.tag === "HXDI") continue;
      expect(decoded.parts[index]?.data).toEqual(source.data);
    }
  });

  it("refuses a file that is not an AF6L backup and a truncated one", async () => {
    await expect(decodeHxbContainer(encoder.encode("not a backup................................"))).rejects.toThrow();
    const bytes = await encodeHxbContainer({ made: 1, parts: [part("GLOB", "{}")] });
    await expect(decodeHxbContainer(bytes.slice(0, 60))).rejects.toThrow();
  });
});
