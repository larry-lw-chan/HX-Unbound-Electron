// The typed objects the preload scripts expose through contextBridge.

import type { FloorJobRequest, MenuAction, ToneViewReply, ToneViewRequest } from "./contracts";
import type { ServerMessage } from "../protocol/messages";
import type { BootConfig, LiveStatus } from "../types/app";
import type { SettingsFileDialogRequest, SettingsFileDialogResult } from "../types/floorSettings";

export interface HostMessageEvent {
  data: ServerMessage;
}

export type HostMessageListener = (event: HostMessageEvent) => void;
export type MenuActionListener = (action: MenuAction) => void;

export interface WorkbenchApi {
  addEventListener(type: "message", listener: HostMessageListener): void;
  removeEventListener(type: "message", listener: HostMessageListener): void;
  postMessage(raw: string): void;
  importDrop(kind: string, files: File[]): Promise<ServerMessage[]>;
  exportPreset(): Promise<ServerMessage[]>;
  liveStatus(): Promise<LiveStatus>;
  reloadBoot(): Promise<ServerMessage[]>;
  onMenuAction(listener: MenuActionListener): () => void;
  settingsFiles(request: SettingsFileDialogRequest): Promise<SettingsFileDialogResult>;
  floorJob(request: FloorJobRequest): Promise<boolean>;
  toneView(request: ToneViewRequest): Promise<ToneViewReply>;
}

export interface ToneKeyApi {
  status(): Promise<{ file: string; saved: boolean } | null>;
  save(value: string): Promise<{ ok: boolean; error?: string }>;
  remove(): Promise<{ ok: boolean }>;
  close(): Promise<boolean>;
}

declare global {
  interface Window {
    hxApi?: WorkbenchApi;
    hxWebview?: WorkbenchApi;
    hxToneKey?: ToneKeyApi;
    __HX_BOOT__?: BootConfig;
  }
}
