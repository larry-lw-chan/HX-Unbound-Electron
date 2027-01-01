import { describe, expect, it } from "vitest";

import {
  blockClipboardCommand,
  type ClipboardKeyEvent,
} from "../../src/renderer/workbench/services/BlockClipboardKeys";

const press = (key: string, extra: Partial<ClipboardKeyEvent> = {}): ClipboardKeyEvent => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  ...extra,
});

describe("block clipboard key bindings", () => {
  it("maps Ctrl/Cmd+C, X and V to copy, cut, paste before, and Shift+V to paste after", () => {
    for (const extra of [{ metaKey: true }, { ctrlKey: true }]) {
      expect(blockClipboardCommand(press("c", extra))).toBe("copy");
      expect(blockClipboardCommand(press("X", extra))).toBe("cut");
      expect(blockClipboardCommand(press("v", extra))).toBe("pasteBefore");
      expect(blockClipboardCommand(press("V", { ...extra, shiftKey: true }))).toBe("pasteAfter");
      expect(blockClipboardCommand(press("Backspace", { ...extra, shiftKey: true }))).toBe("clearAll");
    }
  });

  it("leaves plain keys, other modifiers and unrelated shortcuts alone", () => {
    expect(blockClipboardCommand(press("c"))).toBeNull();
    expect(blockClipboardCommand(press("c", { metaKey: true, shiftKey: true }))).toBeNull();
    expect(blockClipboardCommand(press("v", { ctrlKey: true, altKey: true }))).toBeNull();
    expect(blockClipboardCommand(press("z", { ctrlKey: true }))).toBeNull();
    expect(blockClipboardCommand(press("Backspace", { ctrlKey: true }))).toBeNull();
  });
});
