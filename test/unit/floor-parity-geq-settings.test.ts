import { describe, expect, it } from "vitest";

import { GEQ_SETTINGS, fitsGeqValue } from "../../src/domain/backend/flooraux/geqSettings";
import { CMD_READ_SETTING, CMD_WRITE_SETTING, K_SETTING_ID, K_VALUE } from "../../src/domain/backend/usb/constants";
import { mapGet, usbMap } from "../../src/domain/backend/usb/types";
import { readGeqSettings, resetGeqSettings, writeGeqSetting } from "../../src/main/services/floor/FloorAuxProtocol";
import { auxWorkerResponse } from "../../src/main/workers/FloorAuxWorker";

type Body = Parameters<typeof mapGet>[0];

function fakeChannel(initial: Record<number, number> = {}) {
  const held = new Map<number, number>(Object.entries(initial).map(([key, value]) => [Number(key), value]));
  const writes: { number: number; value: unknown }[] = [];
  return {
    held,
    writes,
    request(command: number, body: unknown) {
      const id = mapGet(body as Body, K_SETTING_ID) as number;
      if (command === CMD_READ_SETTING)
        return usbMap([
          [K_SETTING_ID, id],
          [K_VALUE, held.get(id) ?? 0],
        ]);
      if (command !== CMD_WRITE_SETTING) throw new Error("unexpected command");
      const value = mapGet(body as Body, K_VALUE) as number;
      writes.push({ number: id, value });
      held.set(id, value);
      return usbMap([]);
    },
  };
}

describe("Global EQ settings 190..203", () => {
  it("uses the reference ranges and Reset defaults", () => {
    expect(fitsGeqValue(190, 110)).toBe(110);
    expect(fitsGeqValue(190, 19.9)).toBeNull();
    expect(fitsGeqValue(192, 12)).toBe(12);
    expect(fitsGeqValue(192, 13)).toBeNull();
    expect(fitsGeqValue(202, 2)).toBe(2);
    expect(fitsGeqValue(202, 1.5)).toBeNull();
    expect(fitsGeqValue(203, true)).toBe(true);
    expect(fitsGeqValue(203, 1)).toBeNull();
    expect(fitsGeqValue(999, 0)).toBeNull();
    expect(GEQ_SETTINGS[190]?.default).toBe(110);
    expect(GEQ_SETTINGS[199]?.default).toBe(19.9);
    expect(GEQ_SETTINGS[200]?.default).toBe(20100);
    expect(GEQ_SETTINGS[202]?.default).toBeNull();
    expect(GEQ_SETTINGS[203]?.default).toBeNull();
  });

  it("reads all 14 settings and turns the bypass into a boolean", () => {
    const channel = fakeChannel({ 203: 1, 190: 110 });
    const values = readGeqSettings(channel);
    expect(Object.keys(values)).toHaveLength(14);
    expect(values[203]).toBe(true);
    expect(values[190]).toBe(110);
    expect(readGeqSettings(fakeChannel({ 203: 0 }))[203]).toBe(false);
  });

  it("writes a value after its range check and compares the read-back", () => {
    const channel = fakeChannel();
    expect(writeGeqSetting(channel, 192, 3.5)).toEqual({ ok: true, value: 3.5 });
    expect(channel.writes).toEqual([{ number: 192, value: 3.5 }]);
    expect(writeGeqSetting(channel, 192, 20)).toMatchObject({ ok: false, outcome: "refused" });
    expect(channel.writes).toHaveLength(1);
    expect(writeGeqSetting(channel, 203, true)).toEqual({ ok: true, value: true });
    expect(channel.held.get(203)).toBe(1);
  });

  it("says the Floor did not take the value when the read-back differs", () => {
    const channel = {
      request: () =>
        usbMap([
          [K_SETTING_ID, 202],
          [K_VALUE, 0],
        ]),
    };
    expect(writeGeqSetting(channel, 202, 2)).toMatchObject({ ok: false, reason: "The Floor did not take this value." });
  });

  it("Reset writes the defaults of 190..201 and leaves apply EQ and on", () => {
    const channel = fakeChannel();
    const outcomes = resetGeqSettings(channel);
    expect(outcomes).toHaveLength(12);
    expect(outcomes.every((outcome) => outcome.ok)).toBe(true);
    expect(channel.writes.map((write) => write.number)).toEqual([
      190, 191, 192, 193, 194, 195, 196, 197, 198, 199, 200, 201,
    ]);
  });
});

describe("parity-aux geq worker answers", () => {
  it("reads and sets on the session's own settings channel, refuses other families", () => {
    const channel = fakeChannel({ 203: 1 });
    const session = { editor: { editor: channel } } as never;
    expect(auxWorkerResponse(1, session, { family: "geq", action: "read" })).toMatchObject({
      id: 1,
      ok: true,
      result: "confirmed",
    });
    expect(auxWorkerResponse(2, session, { family: "geq", action: "set", number: 192, value: 2.5 })).toMatchObject({
      ok: true,
      result: "confirmed",
      value: 2.5,
    });
    expect(auxWorkerResponse(3, session, { family: "favourite", action: "read" })).toMatchObject({
      result: "refused",
    });
    expect(auxWorkerResponse(4, null, { family: "geq", action: "read" })).toMatchObject({ ok: false });
  });
});
