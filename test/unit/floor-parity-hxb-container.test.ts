import { describe, expect, it } from "vitest";

import { decodeHxbContainer, encodeHxbContainer } from "../../src/domain/backend/floorfiles/hxb";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function part(tag: string, text: string): { tag: string; data: Uint8Array } {
  return { tag, data: encoder.encode(text) };
}

function u64(bytes: Uint8Array, at: number): number {
  return Number(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(at, true));
}

describe("HXB container codec", () => {
  it("writes the AF6L header, block table and blocks, and round-trips every part", async () => {
    const parts = [
      { tag: "IDXH", data: new Uint8Array(24), plain: true },
      part("GLOB", '{"System":{"A":1}}'),
      { tag: "I005", data: new Uint8Array([1, 2, 3, 4]) },
      part("SL00", '{"schema":"L6Setlist","data":{"meta":{"name":"Setlist 1"}}}'),
    ];
    const bytes = await encodeHxbContainer({ parts });
    expect(decoder.decode(bytes.slice(0, 4))).toBe("AF6L");
    expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(1);
    const count = u64(bytes, 16);
    expect(count).toBe(parts.length);
    expect(u64(bytes, 8)).toBe(bytes.length - 36 * parts.length);
    const decoded = await decodeHxbContainer(bytes);
    expect(decoded.parts.map((entry) => entry.tag)).toEqual(parts.map((entry) => entry.tag));
    for (const [index, source] of parts.entries()) expect(decoded.parts[index]?.data).toEqual(source.data);
    expect(decoded.parts[0]?.plain).toBe(true);
    expect(decoded.parts[1]?.plain).toBeUndefined();
  });

  it("refuses a file that is not an AF6L backup and a truncated one", async () => {
    await expect(decodeHxbContainer(encoder.encode("not a backup................"))).rejects.toThrow();
    const bytes = await encodeHxbContainer({ parts: [part("GLOB", "{}")] });
    await expect(decodeHxbContainer(bytes.slice(0, 40))).rejects.toThrow();
    await expect(decodeHxbContainer(bytes.slice(0, bytes.length - 1))).rejects.toThrow();
  });

  it("refuses a block whose stored bytes were changed", async () => {
    const bytes = await encodeHxbContainer({ parts: [part("GLOB", '{"a":1}'), part("SL00", '{"b":2}')] });
    const broken = new Uint8Array(bytes);
    broken[30] = (broken[30] ?? 0) ^ 0xff;
    await expect(decodeHxbContainer(broken)).rejects.toThrow();
  });
});
