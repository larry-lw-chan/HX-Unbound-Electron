import { describe, expect, it } from "vitest";

import { globalSettingsRows, readGlobalSettingsValue } from "../../src/domain/backend/firmware/globalSettingsList";
import { CMD_ALL_SETTINGS, CMD_READ_SETTING, CMD_WRITE_SETTING, K_VALUE } from "../../src/domain/backend/usb/constants";
import { encodeUsbMessagePack } from "../../src/domain/backend/usb/msgpackEncode";
import { usbMap } from "../../src/domain/backend/usb/types";
import { LiveFloorSettingsPort } from "../../src/main/services/floor/LiveFloorSettingsPort";

/** One all-settings answer's bytes: group -> list of number/value maps. */
function allSettingsBytes(groups: Map<number, Map<number, unknown>>): Uint8Array {
  const answer = usbMap(
    [...groups].map(([group, values]) => [
      group,
      [...values].map(([number, value]) => usbMap([[number, value as never]])),
    ]),
  );
  return encodeUsbMessagePack(answer);
}

const VALUES = new Map<number, Map<number, unknown>>([
  [0, new Map([[159, 3]])],
  [
    2,
    new Map<number, unknown>([
      [27, true],
      [73, 1],
      [31, 0],
    ]),
  ],
]);

function fakeSession() {
  const values = new Map([...VALUES].map(([group, entries]) => [group, new Map(entries)]));
  const writes: [number, unknown][] = [];
  const request = (command: number, params?: unknown) => {
    if (command === CMD_ALL_SETTINGS) return allSettingsBytes(values);
    if (command === CMD_WRITE_SETTING) {
      const map = params as Map<number, unknown>;
      const setting = Number(map.get(118));
      writes.push([setting, map.get(119)]);
      values.get(2)?.set(setting, map.get(119));
      return null;
    }
    if (command === CMD_READ_SETTING) return null;
    throw new Error("unexpected command " + command);
  };
  const session = {
    editor: { info: () => null, editor: { request } },
    syncEpoch: "global-test",
  } as unknown as ConstructorParameters<typeof LiveFloorSettingsPort>[0];
  return { session, values, writes };
}

describe("all-settings answer", () => {
  it("decodes groups and maps stock names, words, defaults and items", () => {
    const reply = allSettingsBytes(VALUES);
    const values = readGlobalSettingsValue(reply);
    expect(values?.get(2)?.get(27)).toBe(true);
    const rows = globalSettingsRows(values!);
    expect(rows).toHaveLength(54);
    expect(rows[0]).toMatchObject({ identifier: "31", group: "Ins/Outs", label: "Guitar In Pad", page: "1" });
    expect(rows.find((row) => row.identifier === "27")).toMatchObject({
      label: "Preset Numbering",
      rawValue: true,
      displayValue: "000-127",
      defaultValue: false,
      changed: true,
      permission: "writable-choice",
      choices: [false, true],
      choiceLabels: ["01A-32D", "000-127"],
    });
    expect(rows.find((row) => row.identifier === "31")).toMatchObject({
      rawValue: 0,
      displayValue: "Off",
      permission: "read-only",
    });
    expect(rows.find((row) => row.identifier === "159")).toMatchObject({
      group: "Ins/Outs",
      rawValue: 3,
      displayValue: "XLR",
      permission: "read-only",
    });
  });

  it("rejects a reply that is not a MessagePack group map", () => {
    expect(readGlobalSettingsValue(new Uint8Array([0xff]))).toBeNull();
    expect(readGlobalSettingsValue(null)).toBeNull();
  });
});

describe("live global settings port", () => {
  it("reads the stock rows without an Unbound table and writes one writable choice", async () => {
    const { session, values, writes } = fakeSession();
    const port = new LiveFloorSettingsPort(session);
    const reading = await port.read();
    expect(reading.status).toBe("current");
    const rows = reading.groups.flatMap((group) => group.rows);
    expect(rows.length).toBe(54);
    expect(rows.find((row) => row.identifier === "27")?.displayValue).toBe("000-127");
    expect(await port.write("27", false)).toBe("confirmed");
    expect(writes).toEqual([[27, false]]);
    expect(values.get(2)?.get(27)).toBe(false);
    const again = await port.read();
    expect(again.groups.flatMap((group) => group.rows).find((row) => row.identifier === "27")?.rawValue).toBe(false);
  });

  it("refuses a stock write whose shown value changed before the write", async () => {
    const { session, values, writes } = fakeSession();
    const port = new LiveFloorSettingsPort(session);
    await port.read();
    values.get(2)?.set(27, false);
    expect(await port.write("27", true)).toBe("refused");
    expect(writes).toEqual([]);
  });
});
