import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { AmpNumber } from "../../src/shared/types/floorCapture";
import {
  AMP_STATE_WORDS,
  AMP_VERSION_NAMES,
  ampNumberChoices,
  ampNumberWords,
  ampOfCapture,
  ampSendVersions,
  ampVersionRows,
  nextFreeNumber,
  pickerKey,
  pickerMove,
  pickerSendLabel,
  pickerWords,
} from "../../src/renderer/workbench/services/AmpNumberView";
import AmpNumberPanel from "../../src/renderer/workbench/components/floor-parity/AmpNumberPanel";
import AmpNumberPicker from "../../src/renderer/workbench/components/floor-parity/AmpNumberPicker";
import {
  AmpRefusalDialog,
  AmpReplaceDialog,
  AmpUsersDialog,
  ampUsersSentence,
} from "../../src/renderer/workbench/components/floor-parity/AmpNumberDialogs";

function amp(number: number, versions: AmpNumber["versions"], ampId = "00112233"): AmpNumber {
  return { ampId, number, versions, state: versions.some((item) => item.state !== "onFloor") ? "toSend" : "onFloor" };
}

describe("one amp number view", () => {
  const four = amp(4, [
    { version: "light16", place: 2, state: "onFloor" },
    { version: "original", place: 1, state: "toSend" },
    { version: "full", place: 5, state: "damaged" },
  ]);

  it("names the versions in version order with their state words", () => {
    expect(ampVersionRows(four)).toEqual([
      { version: "original", place: 1, state: "toSend", name: "A2 Lite", words: "To send" },
      { version: "light16", place: 2, state: "onFloor", name: "Lite 16", words: "On the Floor" },
      { version: "full", place: 5, state: "damaged", name: "Full", words: "Damaged" },
    ]);
    expect(AMP_VERSION_NAMES.pedal).toBe("Pedal");
    expect(AMP_STATE_WORDS.madeAgain).toBe("To send (made again)");
    expect(ampNumberWords(four)).toBe("Number 4 · 1 of 3 versions on the Floor");
  });

  it("finds an amp for a library capture identity by its shared amp id", () => {
    expect(ampOfCapture([four], "00112233aabbccdd")).toBe(four);
    expect(ampOfCapture([four], "ffffffffaabbccdd")).toBeNull();
    expect(ampOfCapture(undefined, "00112233aabbccdd")).toBeNull();
  });

  it("labels the 128 numbers free, this amp's own, or held by another amp", () => {
    const other = amp(9, [{ version: "original", place: 1, state: "onFloor" }], "deadbeef");
    const choices = ampNumberChoices([four, other], 4);
    expect(choices).toHaveLength(128);
    expect(choices[3]).toMatchObject({ number: 4, kind: "own" });
    expect(choices[8]).toMatchObject({ number: 9, kind: "other", words: "Another amp" });
    expect(choices[0]).toMatchObject({ number: 1, kind: "free", words: "Free" });
    expect(nextFreeNumber([four, other])).toBe(1);
    expect(nextFreeNumber(Array.from({ length: 128 }, (_, i) => amp(i + 1, [])))).toBeNull();
  });

  it("ticks only the versions the amp does not already have on the Floor there", () => {
    expect(ampSendVersions(four, ["original", "light16", "full"])).toEqual(["original", "full"]);
    expect(ampSendVersions(undefined, ["original"])).toEqual(["original"]);
  });

  it("moves the picker by arrows, Home/End and typed digits", () => {
    expect(pickerMove(5, "ArrowDown")).toBe(6);
    expect(pickerMove(5, "ArrowUp")).toBe(4);
    expect(pickerMove(128, "ArrowRight")).toBe(128);
    expect(pickerMove(1, "ArrowLeft")).toBe(1);
    expect(pickerMove(5, "Home")).toBe(1);
    expect(pickerMove(5, "End")).toBe(128);
    expect(pickerMove(5, "a")).toBeNull();
    expect(pickerKey(5, "1", "")).toEqual({ picked: 1, typed: "1" });
    expect(pickerKey(5, "2", "1")).toEqual({ picked: 12, typed: "12" });
    expect(pickerKey(12, "9", "12")).toEqual({ picked: 12, typed: "129" });
    expect(pickerKey(5, "ArrowDown", "1")).toEqual({ picked: 6, typed: "" });
    expect(pickerWords(ampNumberChoices([four], 4)[3]!)).toBe("Number 4 is this amp's number.");
    expect(pickerWords(ampNumberChoices([four], 4)[8]!)).toBe("Number 9 is free.");
    expect(pickerSendLabel(ampNumberChoices([four], 4)[8]!)).toBe("Send to number 9");
  });
});

describe("one amp number components", () => {
  const four = amp(4, [
    { version: "original", place: 1, state: "onFloor" },
    { version: "light16", place: 2, state: "toSend" },
  ]);
  const nine = amp(9, [{ version: "original", place: 1, state: "onFloor" }], "deadbeef");

  it("renders one number with its versions, places and states", () => {
    const markup = renderToStaticMarkup(createElement(AmpNumberPanel, { amp: four }));
    expect(markup).toContain("Number 4");
    expect(markup).toContain("A2 Lite");
    expect(markup).toContain("Lite 16");
    expect(markup).toContain("place 2");
    expect(markup).toContain("To send");
    expect(markup).toContain("Send to number…");
    expect(markup).toContain("Take off the Floor");
  });

  it("renders the number picker with its listbox, ticks and conflict words", () => {
    const markup = renderToStaticMarkup(
      createElement(AmpNumberPicker, {
        amps: [four, nine],
        amp: four,
        name: "Mesa",
        onSend: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(markup).toContain('role="listbox"');
    expect(markup).toContain('aria-activedescendant="amp-number-4"');
    expect(markup).toContain("Number 4 is this amp&#x27;s number.");
    expect(markup).toContain("Send to number 4");
    expect(markup).toContain("Lite 16");
    expect(markup).toContain("To send");
  });

  it("names the replaced amp and the presets that play the number", () => {
    expect(ampUsersSentence(["Lead"], 4, "Mesa")).toBe("1 preset plays number 4 (Lead): it will play Mesa.");
    expect(ampUsersSentence(["Lead", "Clean", "A", "B"], 4, "Mesa")).toBe(
      "4 presets play number 4 (Lead, Clean, A and 1 more): they will play Mesa.",
    );
    expect(ampUsersSentence([], 4, "Mesa")).toBe("No stored preset plays number 4.");
    const markup = renderToStaticMarkup(
      createElement(AmpReplaceDialog, {
        number: 9,
        name: "Mesa",
        replaces: "deadbeef",
        users: ["Lead"],
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(markup).toContain("Replaces deadbeef at number 9");
    expect(markup).toContain("Lead");
    expect(markup).toContain("Replace and send to number 9");
  });

  it("asks about the presets using the number before a take-off and shows refusals", () => {
    const markup = renderToStaticMarkup(
      createElement(AmpUsersDialog, {
        action: "take-off",
        number: 4,
        users: ["Clean", "Lead"],
        message: "Number 4 is used by Clean, Lead. Take it off the Floor anyway?",
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(markup).toContain("Take off the Floor");
    expect(markup).toContain("Clean");
    expect(markup).toContain("Lead");
    expect(markup).toContain("Take it off anyway");
    const refused = renderToStaticMarkup(
      createElement(AmpRefusalDialog, {
        number: 4,
        reason: "Number 4 is played by Clean. Nothing was taken off.",
        onClose: () => undefined,
      }),
    );
    expect(refused).toContain("Number 4 not changed");
    expect(refused).toContain("played by Clean");
  });
});
