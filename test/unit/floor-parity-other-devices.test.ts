import { describe, expect, it } from "vitest";

import { FileProblem } from "../../src/domain/backend/floorfiles/fileProblem";
import { isOtherDevice, translateOtherDevice } from "../../src/domain/backend/floorfiles/otherDevices";
import { POD_GO_REFUSAL, presetFileKind } from "../../src/domain/backend/floorfiles/presetFiles";

const STOMP = 2162694;
const STOMP_XL = 2162699;
const EFFECTS = 2162693;

function stompTone() {
  return {
    dsp0: {
      inputA: { "@input": 1 },
      outputB: { "@output": 6, Type: true },
      block0: { "@model": "HD2_AmpTest", "@position": 0 },
    },
    dsp1: {},
    global: { "@topology0": "AB" },
    controller: {
      dsp0: {
        block0: { Drive: { "@controller": 9 }, Bass: { "@controller": 1 } },
      },
    },
    footswitch: {},
  };
}

describe("other device conversion", () => {
  it("knows the HX Stomp, HX Stomp XL and HX Effects device numbers", () => {
    expect(isOtherDevice(STOMP)).toBe(true);
    expect(isOtherDevice(STOMP_XL)).toBe(true);
    expect(isOtherDevice(EFFECTS)).toBe(true);
    expect(isOtherDevice(0x210001)).toBe(false);
  });

  it("reads an HX Stomp tone as the Floor's: ends, topology and controller numbers", () => {
    const out = translateOtherDevice(stompTone(), STOMP);
    expect(out.note).toContain("made on an HX Stomp");
    expect(out.note).toContain("lane B goes to Send 1/2");
    const dsp0 = out.tone.dsp0 as Record<string, Record<string, unknown>>;
    expect(dsp0.inputA?.["@model"]).toBe("HD2_AppDSPFlow1Input");
    expect(dsp0.outputB?.["@model"]).toBe("HD2_AppDSPFlowOutput");
    expect(dsp0.outputB?.["@output"]).toBe(7);
    const controller = out.tone.controller as Record<string, Record<string, Record<string, Record<string, number>>>>;
    expect(controller.dsp0?.block0?.Drive?.["@controller"]).toBe(19);
    expect(controller.dsp0?.block0?.Bass?.["@controller"]).toBe(1);
    expect((out.tone.dsp1 as Record<string, unknown>).outputA).toBeDefined();
    expect((out.tone.global as Record<string, unknown>)["@topology1"]).toBe("A");
  });

  it("moves an HX Stomp footswitch 1 controller to a free floor footswitch", () => {
    const tone = stompTone();
    (tone.controller.dsp0.block0 as Record<string, unknown>).Mix = { "@controller": 3, "@fs_label": "FS1" };
    const out = translateOtherDevice(tone, STOMP);
    const controller = out.tone.controller as Record<string, Record<string, Record<string, Record<string, number>>>>;
    expect(controller.dsp0?.block0?.Mix?.["@controller"]).toBe(13);
    expect(out.note).toContain("footswitch 1 is now footswitch 8");
  });

  it("reads HX Stomp XL snapshots and refuses what its switch numbers cannot say", () => {
    const tone = stompTone();
    (tone.controller.dsp0.block0.Drive as Record<string, unknown>)["@controller"] = 12;
    (tone.controller.dsp0.block0 as Record<string, unknown>).Mix = { "@controller": 3, "@fs_label": "FS1" };
    const out = translateOtherDevice(tone, STOMP_XL);
    const controller = out.tone.controller as Record<string, Record<string, Record<string, Record<string, number>>>>;
    expect(controller.dsp0?.block0?.Drive?.["@controller"]).toBe(19);
    expect(controller.dsp0?.block0?.Mix).toBeUndefined();
    expect(out.note).toContain("left out, because their numbers there are not known");
  });

  it("reads HX Effects presets, leaving out its controllers and Ext Amp commands and saying it is unchecked", () => {
    const tone = {
      dsp0: { block0: { "@model": "HD2_AmpTest", "@position": 0 } },
      dsp1: {},
      global: { "@topology0": "A" },
      controller: { dsp0: { block0: { Drive: { "@controller": 2 } } } },
      footswitch: { dsp0: { block0: { "@fs_label": "FS1", "@fs_index": 1 } } },
      commandFS1: { "@command": 7 },
    };
    const out = translateOtherDevice(tone, EFFECTS);
    expect(out.note).toContain("made on an HX Effects");
    expect(out.note).toContain("a command for an amp");
    expect(out.note).toContain("look at its footswitches: their numbers were never checked");
    expect(out.tone.commandFS1).toBeUndefined();
    const controller = out.tone.controller as Record<string, Record<string, Record<string, unknown>>>;
    expect(controller.dsp0?.block0?.Drive).toBeUndefined();
  });

  it("refuses a second path, a ninth place and a preset of a device it does not translate", () => {
    const twoPaths = stompTone();
    (twoPaths.dsp1 as Record<string, unknown>).block0 = { "@model": "HD2_AmpTest" };
    expect(() => translateOtherDevice(twoPaths, STOMP)).toThrow(FileProblem);
    expect(() => translateOtherDevice(twoPaths, STOMP)).toThrow("second path");
    const far = stompTone();
    (far.dsp0.block0 as Record<string, unknown>)["@position"] = 8;
    expect(() => translateOtherDevice(far, STOMP)).toThrow("ninth place");
    expect(() => translateOtherDevice(stompTone(), 0x210001)).toThrow(FileProblem);
  });

  it("refuses a POD Go preset by its suffix with a sentence naming the device", () => {
    expect(presetFileKind("song.pgp")).toBe("pgp");
    expect(POD_GO_REFUSAL).toContain("POD Go");
  });
});
