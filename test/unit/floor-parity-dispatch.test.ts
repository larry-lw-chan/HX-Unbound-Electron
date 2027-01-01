import { describe, expect, it, vi } from "vitest";

import { DemoSessionService } from "../../src/domain/backend";
import { liveParityAction, type LiveParityPort } from "../../src/domain/backend/live/liveParityDispatch";
import type { ServerMessage } from "../../src/shared/protocol/messages";
import { sessionCatalog } from "./fixtures/sessionCatalog";

const handled: ServerMessage[] = [{ type: "notice", text: "handled" }];

function host(port?: LiveParityPort) {
  return { notice: (text: string): ServerMessage[] => [{ type: "notice", text }], ...(port ? { parity: port } : {}) };
}

describe("parity action dispatch", () => {
  it("passes a validated places request to the port", () => {
    const handle = vi.fn((_name: string, _value: unknown) => handled);
    expect(liveParityAction(host({ handle }), "places", { what: "read", setlist: 2 })).toEqual(handled);
    expect(handle).toHaveBeenCalledWith("places", { what: "read", setlist: 2 });
  });

  it("refuses malformed values before the port sees them", () => {
    const handle = vi.fn((_name: string, _value: unknown) => handled);
    const invalid: [string, unknown][] = [
      ["places", { what: "read" }],
      ["places", { what: "saveAs", setlist: 0, number: 1, name: "x" }],
      ["backup", { what: "explode" }],
      ["files", { what: "importSetlist", paths: [] }],
      ["files", { what: "exportBundle", seen: { setlist: -1, number: 0 } }],
    ];
    for (const [name, value] of invalid) {
      const answer = liveParityAction(host({ handle }), name, value);
      expect(answer).toEqual([{ type: "notice", text: expect.stringContaining("could not be read") }]);
    }
    expect(handle).not.toHaveBeenCalled();
  });

  it("routes the backup and file families after validation", () => {
    const handle = vi.fn((_name: string, _value: unknown) => handled);
    liveParityAction(host({ handle }), "backup", { what: "create" });
    liveParityAction(host({ handle }), "files", { what: "exportSetlist", seen: { setlist: 0, number: 3 } });
    expect(handle.mock.calls.map((call) => call[0])).toEqual(["backup", "files"]);
  });

  it("leaves the other action families to the dispatchers that own them", () => {
    expect(liveParityAction(host({ handle: () => handled }), "set", { a: 1 })).toBeUndefined();
    expect(liveParityAction(host({ handle: () => handled }), "places", { what: "read", setlist: 0 })).toBeDefined();
  });

  it("says so when the session has no parity port", () => {
    const answer = liveParityAction(host(), "backup", { what: "restore" });
    expect(answer).toEqual([{ type: "notice", text: expect.stringContaining("not available") }]);
  });

  it("mirrors the dispatch in the offline demo session", async () => {
    const handle = vi.fn((_name: string, _value: unknown) => handled);
    const session = new DemoSessionService(sessionCatalog(), { parity: { handle } });
    expect(await session.handle({ name: "backup", value: { what: "create" } })).toEqual(handled);
    expect(handle).toHaveBeenCalledWith("backup", { what: "create" });
    const bad = await session.handle({ name: "backup", value: { what: "explode" } });
    expect(bad[0]?.type).toBe("notice");
    expect(handle).toHaveBeenCalledTimes(1);
  });
});
