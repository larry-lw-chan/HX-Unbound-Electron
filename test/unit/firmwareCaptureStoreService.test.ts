import { describe, expect, it } from "vitest";

import { FirmwareOperationService } from "../../src/main/services/floor/FirmwareOperationService";
import { CaptureStoreService } from "../../src/main/services/floor/CaptureStoreService";
import { profileState } from "../fixtures/floor-firmware/FloorSimulator";
import type { FirmwareCapabilityState } from "../../src/shared/types/floorFirmware";

describe("capture-store coordinator", () => {
  it("routes a list through the operation service and keeps its confirmed value", async () => {
    const operations = new FirmwareOperationService({
      send: async (request) => ({
        id: request.id,
        ok: true,
        result: "confirmed",
        value: { connectionId: "c", entries: [] },
      }),
    });
    const result = await new CaptureStoreService(operations).list(profileState("all-kinds-store"));
    expect(result.kind).toBe("operation");
    if (result.kind !== "operation") return;
    expect(result.operation.state).toBe("confirmed");
    expect(result.operation.value).toEqual({ connectionId: "c", entries: [] });
  });

  it("refuses store actions on no-store firmware or a kind the store does not accept", async () => {
    let calls = 0;
    const operations = new FirmwareOperationService({
      send: async (request) => {
        calls += 1;
        return { id: request.id, ok: true, result: "confirmed" };
      },
    });
    const service = new CaptureStoreService(operations);
    expect((await service.list(profileState("no-store"))).kind).toBe("refused");
    expect((await service.capture(profileState("full-only-store"), { action: "upload", kind: "original" })).kind).toBe(
      "refused",
    );
    expect(calls).toBe(0);
  });

  it("routes number-level actions only on firmware that reports the version store", async () => {
    const requests: { method: string; params: unknown }[] = [];
    const operations = new FirmwareOperationService({
      send: async (request) => {
        requests.push({ method: request.method, params: request.method === "capture-store" ? request.params : null });
        return { id: request.id, ok: true, result: "confirmed", value: { number: 4 } };
      },
    });
    const service = new CaptureStoreService(operations);
    const plain = profileState("all-kinds-store");
    if (plain.status !== "current") throw new Error("expected a current capability state");
    expect((await service.listNumber(plain, 4)).kind).toBe("refused");
    expect(requests).toHaveLength(0);
    const versioned: FirmwareCapabilityState = {
      ...plain,
      capabilities: {
        ...plain.capabilities,
        captureStore: { ...plain.capabilities.captureStore, versionRegion: true },
      },
    };
    expect((await service.listNumber(versioned, 4)).kind).toBe("operation");
    await service.missingAtNumber(versioned, 4);
    await service.takeOffNumber(versioned, 4);
    const data = new Uint8Array([1]);
    await service.sendMissingVersion(versioned, { number: 4, kind: "light16", ampId: "amp-1", name: "Amp", data });
    await service.changeNumber(versioned, {
      from: 4,
      number: 7,
      kind: "light16",
      ampId: "amp-1",
      name: "Amp",
      data,
    });
    await service.migrateLegacy(versioned, { number: 4, kind: "original", ampId: "amp-1", confirm: true });
    expect(requests.map((request) => (request.params as { action: string }).action)).toEqual([
      "number-list",
      "number-missing",
      "number-clear",
      "number-send-missing",
      "number-change",
      "number-migrate-legacy",
    ]);
    expect(requests[4]?.params).toMatchObject({ action: "number-change", from: 4, number: 7, ampId: "amp-1" });
    expect(requests[5]?.params).toMatchObject({ action: "number-migrate-legacy", number: 4, confirm: true });
  });
});
