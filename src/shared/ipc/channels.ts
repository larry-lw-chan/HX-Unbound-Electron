// Channel names shared by the Electron main process and its preload scripts. Keeping the contract in one place
// stops a rename from reaching only one side of the context-isolation boundary.

export const IPC_CHANNELS = Object.freeze({
  messages: "hx:messages",
  action: "hx:action",
  choose: "hx:choose",
  drop: "hx:drop-files",
  savePreset: "hx:save-preset",
  boot: "hx:boot",
  command: "hx:command",
  liveStatus: "hx:live-status",
  keyStatus: "hx:key-status",
  keySave: "hx:key-save",
  keyRemove: "hx:key-remove",
  keyClose: "hx:key-close",
  settingsFiles: "hx:settings-files",
  floorJob: "hx:floor-job",
  toneView: "hx:tone-view",
} as const);

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export type IpcInvokeChannel =
  | typeof IPC_CHANNELS.choose
  | typeof IPC_CHANNELS.drop
  | typeof IPC_CHANNELS.savePreset
  | typeof IPC_CHANNELS.boot
  | typeof IPC_CHANNELS.command
  | typeof IPC_CHANNELS.liveStatus
  | typeof IPC_CHANNELS.keyStatus
  | typeof IPC_CHANNELS.keySave
  | typeof IPC_CHANNELS.keyRemove
  | typeof IPC_CHANNELS.keyClose
  | typeof IPC_CHANNELS.settingsFiles
  | typeof IPC_CHANNELS.floorJob
  | typeof IPC_CHANNELS.toneView;

export type IpcEventChannel = typeof IPC_CHANNELS.messages | typeof IPC_CHANNELS.action;
