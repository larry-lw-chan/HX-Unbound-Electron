// A synthetic unit and its catalog for LiveSessionService tests.

import {
  MAGIC,
  K_BODY,
  K_BODY_MODEL,
  K_MODEL_CAB,
  K_MODEL_LINKED,
  K_TYPE,
  TYPE_BLOCK,
  blockModel,
  blockValues,
  decode,
  encode,
  emptySlot,
  grid,
  newBlock,
  setBlockEnabled,
} from '../../../src/domain/backend/helix/helixBlob';
import {
  setSnapshotEnabled,
  setSnapshotValue,
  snapshotIndex,
  snapshotRecord,
} from '../../../src/domain/backend/helix/helixSnapshots';
import type { WireMap } from '../../../src/domain/backend/helix/wireTypes';
import { modelDefaults, type ModelDefaults, type SymbolEntry } from '../../../src/domain/backend/live';
import type { LiveEditor } from '../../../src/domain/backend/live/liveTypes';
import type { SessionCatalog, SessionModelParam } from '../../../src/domain/backend';
import type { CurrentPreset } from '../../../src/domain/backend/usb/editor';
import { CMD_READ_SETTING, K_SETTING_ID, K_VALUE } from '../../../src/domain/backend/usb/constants';
import type { UsbMap, UsbValue } from '../../../src/domain/backend/usb/types';
import { usbMap } from '../../../src/domain/backend/usb/types';
import { sessionCatalog } from './sessionCatalog';

function map(entries: [unknown, unknown][]): WireMap {
  return new Map(entries);
}

function params(...names: string[]): SessionModelParam[] {
  return names.map(name => name === '@trails' || name === 'bypass'
    ? { id: name, default: false, kind: 'switch' }
    : { id: name, min: 0, max: 1, default: 0.5, kind: 'knob' });
}

export function liveCatalog(): SessionCatalog {
  const catalog = sessionCatalog();
  catalog.models = {
    ...catalog.models,
    HD2_AmpTest: { name: 'Amp Test', key: 'amp', category: 'Amp', bypass: true, stereo: false,
      params: params('Drive', 'Bass') },
    HD2_DelayTransistorTape: { name: 'Transistor Tape', key: 'delay', category: 'Delay', bypass: true, stereo: true,
      params: params('Time', 'Feedback', 'WowFlutter', 'Mix', 'Level', 'Headroom', '@trails') },
    HD2_ReverbHxSpring: { name: 'Hot Springs', key: 'reverb', category: 'Reverb', bypass: true, stereo: true,
      params: params('Dwell', 'Mix', '@trails') },
    HD2_CabTest: { name: 'Cab Test', key: 'cab', category: 'Cab', bypass: true,
      params: params('Mic', 'Level') },
    HD2_ReverbPlate: { name: 'Plate', key: 'reverb', category: 'Reverb', bypass: true, stereo: true,
      params: params('Decay', 'Mix') },
    HD2_AppDSPFlow1Input: { name: 'Input', key: 'input', params: params('noiseGate', 'threshold', 'decay') },
    HD2_AppDSPFlow2Input: { name: 'Input', key: 'input', params: params('noiseGate', 'threshold', 'decay') },
    HD2_AppDSPFlowOutput: { name: 'Output', key: 'output', params: params('pan', 'gain') },
    HD2_AppDSPFlowSplitY: { name: 'Split Y', key: 'split', bypass: true, params: params('BalanceA', 'BalanceB', 'bypass') },
    HD2_AppDSPFlowSplitAB: { name: 'Split A/B', key: 'split', bypass: true, params: params('RouteTo', 'bypass') },
    HD2_AppDSPFlowJoin: { name: 'Mixer', key: 'merge', bypass: true,
      params: params('A Level', 'A Pan', 'B Level', 'B Pan', 'B Polarity', 'Level') },
  };
  catalog.inputs = ['Multi', 'Guitar'];
  catalog.outputs = ['Multi', 'Send 1/2'];
  catalog.nam = [];
  return catalog;
}

function symbol(index: number, name: string, parameters: string[]): SymbolEntry {
  return { symbol: name, parameters };
}

export function liveSymbolEntries(): SymbolEntry[] {
  const table: SymbolEntry[] = [
    symbol(0, '', []),
    symbol(1, '', []),
    symbol(2, 'HD2_AmpTest', ['Drive', 'Bass']),
    symbol(3, 'HD2_DelayTransistorTapeMono',
      ['Time', 'Feedback', 'WowFlutter', 'Mix', 'Level', 'Headroom', 'SyncSelect1', 'TempoSync1']),
    symbol(4, 'HD2_ReverbHxSpringStereo', ['Dwell', 'Mix']),
    symbol(5, 'HD2_ReverbPlateStereo', ['Decay', 'Mix']),
    symbol(6, 'HD2_AppDSPFlowSplitY', ['BalanceA', 'BalanceB', 'bypass']),
    symbol(7, 'HD2_AppDSPFlowJoin', ['A Level', 'A Pan', 'B Level', 'B Pan', 'B Polarity', 'Level']),
    symbol(8, 'HD2_AppDSPFlowSplitAB', ['RouteTo', 'bypass']),
  ];
  while (table.length <= 768) table.push(symbol(table.length, '', []));
  return table;
}

export function liveDefaults(): ModelDefaults {
  return modelDefaults([
    { symbolicID: 'HD2_AmpTest', params: [
      { symbolicID: 'Drive', default: 0.35 },
      { symbolicID: 'Bass', default: 0.44 },
    ] },
    { symbolicID: 'HD2_DelayTransistorTape', params: [
      { symbolicID: 'Time', default: 0.5 },
      { symbolicID: 'Feedback', default: 0.54 },
      { symbolicID: 'WowFlutter', default: 0.36 },
      { symbolicID: 'Mix', default: 0.4 },
      { symbolicID: 'Level', default: 0.0 },
      { symbolicID: 'Headroom', default: 0.0 },
      { symbolicID: 'SyncSelect1', default: 11 },
      { symbolicID: 'TempoSync1', default: false },
      { symbolicID: '@trails', default: false },
    ] },
  ]);
}

function endpoint(type: number, body: WireMap): WireMap {
  return map([[K_TYPE, type], [K_BODY, body]]);
}

function snapshot(drive: number): WireMap {
  const enabled = Array.from({ length: 40 }, () => [false, true]);
  return map([
    [0, true],
    [2, [[false, 0, drive]]],
    [3, enabled],
    [4, 'SNAPSHOT 1\0'],
    [5, 120.0],
  ]);
}

export function liveEditBuffer(): Uint8Array {
  const gridA = Array.from({ length: 20 }, () => emptySlot());
  gridA[0] = endpoint(0, map([
    [5, 1],
    [7, map([[2, 3], [3, 3], [4, [true, -60.0, 0.1]]])],
  ]));
  gridA[1] = newBlock(2, 17, [0.35, 0.44], true);
  gridA[2] = newBlock(3, 8, [0.507, 0.2, 0.36, 0.23, 0.0, 0.0, 11, true, false], false);
  gridA[9] = endpoint(1, map([
    [6, 1],
    [7, map([[2, 2], [3, 2], [4, [0.5, 0.0]]])],
  ]));
  gridA[10] = endpoint(2, map([
    [14, map([[5, 0], [7, map([[2, 0], [3, 0], [4, []]])]])],
    [15, map([[8, 6], [13, 0], [10, true], [7, map([[2, 3], [3, 3], [4, [0.5, 0.5, false]]])]])],
    [18, false],
  ]));
  gridA[19] = endpoint(3, map([
    [16, map([[6, 0], [7, map([[2, 0], [3, 0], [4, []]])]])],
    [17, map([[8, 7], [13, 0], [10, true],
      [7, map([[2, 6], [3, 6], [4, [0.0, 0.5, 0.0, 0.5, false, 0.0]]])]])],
    [18, false],
  ]));
  const gridB = Array.from({ length: 20 }, () => emptySlot());
  const snapshots = [snapshot(0.35)];
  for (let index = 1; index < 8; index++) {
    const item = snapshot(index === 1 ? 0.8 : 0.5);
    if (index === 1) (item.get(3) as unknown[][])[1] = [false, false];
    snapshots.push(item);
  }
  const records: (WireMap[] | null)[] = Array.from({ length: 20 }, () => null);
  records[0] = [map([[0, 0], [1, map([[0, 0], [5, 1], [6, map([[28, 0], [29, 0]])]])]])];
  const sections: WireMap = map([
    [0, map([[21, 0], [22, gridA]])],
    [1, map([[21, 0], [22, gridB]])],
    [3, map([[7, 2], [8, Array.from({ length: 8 }, () => null)]])],
    [4, records],
    [2, map([[0, [0]], [1, []]])],
    [5, map([[16, 120.0]])],
    [6, map([[98, 5]])],
    [7, map([[35, 58720288]])],
    [10, map([[6, 0], [10, snapshots]])],
  ]);
  return encode(MAGIC, sections);
}

/** A raw editor channel that answers setting reads for the given settings only. */
function gateChannel(values: Record<number, number>): { request(command: number, params?: UsbValue | null): unknown } {
  return {
    request(command: number, params?: UsbValue | null): unknown {
      if (command !== CMD_READ_SETTING || !(params instanceof Map)) return undefined;
      const number = params.get(K_SETTING_ID);
      if (typeof number !== 'number' || !(number in values)) return undefined;
      return usbMap([[K_SETTING_ID, number], [K_VALUE, values[number] ?? 0]]);
    },
  };
}

export class FakeLiveEditor implements LiveEditor {
  blob: Uint8Array;
  name: string;
  number = 0;
  setlist = 0;
  modified = false;
  presets: string[];
  setlistNamesList: string[];
  otherPresets: string[];
  product: number;
  writes: Uint8Array[] = [];
  fullWrites = 0;
  controlWrites: string[] = [];
  notifications: UsbValue[] = [];
  loads: [number, number][] = [];
  saves: [number, number, string][] = [];
  renames: [number, number, string][] = [];
  closed = false;
  heartbeats = 0;
  refuseControl = false;
  normalizeControl: ((value: boolean | number) => boolean | number) | undefined;
  port: { link: { product?: number }; startHeartbeat(interval?: number): void; stopHeartbeat(): void };

  editor?: { request(command: number, params?: UsbValue | null): unknown };

  constructor(options: {
    blob?: Uint8Array;
    name?: string;
    presets?: string[];
    product?: number;
    gates?: Record<number, number>;
  } = {}) {
    if (options.gates) this.editor = gateChannel(options.gates);
    this.blob = options.blob ?? liveEditBuffer();
    this.name = options.name ?? 'Test Preset';
    this.presets = options.presets ?? ['Test Preset', 'Second Preset'];
    this.setlistNamesList = ['PRESETS', 'USER 1', 'USER 2'];
    this.otherPresets = [...this.presets];
    this.product = options.product ?? 0x4248;
    this.port = {
      link: { product: this.product },
      startHeartbeat: () => { this.heartbeats += 1; },
      stopHeartbeat: () => undefined,
    };
  }

  info(): UsbMap {
    return usbMap([['fmt', 1], ['blocks', [[380, 3250], [768, 750]]], ['feat', []], ['ver', 1]]);
  }

  current(): CurrentPreset {
    return { setlist: this.setlist, preset: this.number, name: this.name, modified: this.modified };
  }

  editBuffer(): Uint8Array {
    return this.blob;
  }

  /** Returns the queued unit notifications. */
  pollNotifications(): UsbValue[] {
    return this.notifications.splice(0);
  }

  setEditBuffer(blob: Uint8Array, settle = 0): void {
    void settle;
    this.fullWrites += 1;
    this.writes.push(blob);
    this.blob = blob;
    this.modified = true;
  }

  private direct(change: (sections: WireMap) => void): void {
    const { sections } = decode(this.blob);
    change(sections);
    this.blob = encode(MAGIC, sections, this.blob);
    this.modified = true;
  }

  clearBlock(block: number): void {
    const dsp = Math.floor(block / 20);
    const at = block % 20;
    this.direct(sections => { grid(sections, dsp)[at] = emptySlot(); });
  }

  setBlockModel(block: number, model: number, paired: number | null = null): void {
    const dsp = Math.floor(block / 20);
    const at = block % 20;
    this.direct(sections => {
      const entry = newBlock(model, 17, [], true);
      const ref = (entry.get(K_BODY) as WireMap).get(K_BODY_MODEL) as WireMap;
      ref.set(K_MODEL_LINKED, paired !== null);
      ref.set(K_MODEL_CAB, paired === null ? -1 : paired);
      grid(sections, dsp)[at] = entry;
    });
  }

  setBlockParam(block: number, index: number, value: boolean | number): void {
    if (this.refuseControl) throw new Error('status 255, error -3');
    const accepted = this.normalizeControl?.(value) ?? value;
    const dsp = Math.floor(block / 20);
    const at = block % 20;
    this.controlWrites.push(`param:${block}:${index}:${String(accepted)}`);
    this.direct(sections => {
      blockValues(grid(sections, dsp)[at] as WireMap)[index] = accepted;
      const record = snapshotRecord(sections, dsp, at, index);
      if (record) setSnapshotValue(sections, snapshotIndex(sections), record.row, accepted);
    });
    this.writes.push(this.blob);
  }

  setBlockEnabled(block: number, enabled: boolean): void {
    if (this.refuseControl) throw new Error('status 255, error -3');
    const accepted = Boolean(this.normalizeControl?.(enabled) ?? enabled);
    const dsp = Math.floor(block / 20);
    const at = block % 20;
    this.controlWrites.push(`enabled:${block}:${String(accepted)}`);
    this.direct(sections => {
      setBlockEnabled(grid(sections, dsp)[at] as WireMap, accepted);
      setSnapshotEnabled(sections, snapshotIndex(sections), dsp, at, accepted);
    });
    this.writes.push(this.blob);
  }

  savePreset(setlist: number, preset: number, name: string, settle = 0): void {
    void settle;
    this.saves.push([setlist, preset, name]);
    this.modified = false;
  }

  renamePreset(setlist: number, preset: number, name: string, settle = 0): void {
    void settle;
    this.renames.push([setlist, preset, name]);
    const names = setlist === 0 ? this.presets : this.otherPresets;
    if (preset < names.length) {
      names[preset] = name;
      if (setlist === this.setlist && preset === this.number) this.name = name;
    }
  }

  renameSetlist(setlist: number, name: string, settle = 0): void {
    void settle;
    if (setlist >= 0 && setlist < this.setlistNamesList.length) this.setlistNamesList[setlist] = name;
  }

  loadPreset(preset: number, setlist = 0, settle = 0): CurrentPreset {
    void settle;
    this.loads.push([setlist, preset]);
    this.setlist = setlist;
    this.number = preset;
    this.modified = false;
    const names = setlist === 0 ? this.presets : this.otherPresets;
    this.name = names[preset] ?? '';
    return this.current();
  }

  presetNames(setlist = 0): string[] {
    return [...(setlist === 0 ? this.presets : this.otherPresets)];
  }

  setlistNames(): string[] {
    return [...this.setlistNamesList];
  }

  irSlots(): [number, string][] { return []; }
  irDescriptor(slot: number): [string, number | null] | null { void slot; return null; }
  irSamples(slot: number): number[] | null { void slot; return null; }
  readIr(slot: number): [string, number[]] | null { void slot; return null; }
  uploadIr(slot: number, name: string, samples: readonly number[], options: { timeout?: number } = {}): void {
    void slot; void name; void samples; void options;
  }
  renameIr(slot: number, name: string): void { void slot; void name; }
  clearIr(slot: number): void { void slot; }

  close(): void {
    this.closed = true;
  }
}

export function rewrittenBlob(change: (sections: WireMap) => void): Uint8Array {
  const source = liveEditBuffer();
  const { sections } = decode(source);
  change(sections);
  return encode(MAGIC, sections, source);
}

export { blockModel, blockValues, grid };
