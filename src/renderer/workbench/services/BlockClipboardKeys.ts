// The Workbench's block clipboard key bindings: Ctrl/Cmd+C copy, X cut, V paste before the selected
// block, Shift+V paste after it, and Ctrl/Cmd+Shift+Backspace clear every block.

export type BlockClipboardCommand = "copy" | "cut" | "pasteBefore" | "pasteAfter" | "clearAll";

/** The keyboard event fields the binding reads. */
export interface ClipboardKeyEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey?: boolean;
}

/** Returns the block clipboard command a key press asks for, or null when the key is for something else. */
export function blockClipboardCommand(event: ClipboardKeyEvent): BlockClipboardCommand | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "c" && !event.shiftKey) return "copy";
  if (key === "x" && !event.shiftKey) return "cut";
  if (key === "v") return event.shiftKey ? "pasteAfter" : "pasteBefore";
  if (key === "backspace" && event.shiftKey) return "clearAll";
  return null;
}
