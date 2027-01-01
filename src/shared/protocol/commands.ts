// The Workbench page's asks: every command a renderer may send over the host bridge.

const CLIENT_COMMAND_NAMES = [
  "add",
  "assign",
  "backup",
  "capture",
  "captureNumber",
  "choose",
  "clear",
  "commandCenter",
  "defaults",
  "demoTone",
  "edit",
  "endpoint",
  "exit",
  "export",
  "files",
  "firmware",
  "floor",
  "favourites",
  "geq",
  "ir",
  "layout",
  "levels",
  "library",
  "liveLook",
  "look",
  "lookSave",
  "menu",
  "menuBar",
  "model",
  "move",
  "moveSplit",
  "pin",
  "places",
  "poll",
  "prefs",
  "preset",
  "redo",
  "reload",
  "remove",
  "rename",
  "route",
  "save",
  "scenePin",
  "select",
  "several",
  "set",
  "setlist",
  "snapValue",
  "snapshot",
  "splitType",
  "tempo",
  "tone",
  "toneView",
  "tool",
  "toolClose",
  "toolDock",
  "toolFront",
  "toolPlace",
  "tray",
  "updates",
  "undo",
] as const;

type ClientCommandName = (typeof CLIENT_COMMAND_NAMES)[number];

/** A renderer ask; the value's shape depends on the named command. */
export type ClientCommand = {
  [Name in ClientCommandName]: { name: Name; value: unknown };
}[ClientCommandName];

/** Checks whether the value is a client command. */
export function isClientCommand(value: unknown): value is ClientCommand {
  if (!value || typeof value !== "object") return false;
  const candidate = value as { name?: unknown };
  return typeof candidate.name === "string" && (CLIENT_COMMAND_NAMES as readonly string[]).includes(candidate.name);
}
