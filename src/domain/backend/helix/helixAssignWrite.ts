// Footswitch bypasses on a block: section 4 bypass assignments mirrored in the section 3 switch table.

import {
  ASSIGNMENTS_SECTION,
  BYPASS_TARGET,
  K_BLOCK,
  K_BYPASS,
  K_CC,
  K_FLAG,
  K_KIND,
  K_MIN,
  K_MAX,
  K_PLACE,
  K_SOURCE,
  K_TARGET,
  K_TARGET_PARAM,
  K_TARGET_PATH,
  K_TARGET_SETTING,
  K_TARGET_TYPE,
  MIDI_CC_SOURCE,
  PARAMETER_KIND,
  SWITCHES,
  SWITCHED_ON,
  SWITCHED_WHAT,
  SWITCH_SECTION,
  SWITCH_ON_BLOCK_KIND,
  SOURCE_ARRAY_LENGTH,
  bypassMatches,
  ccNumber,
  ensureSource,
  flatBlock,
  footswitchForSource,
  gridBlock,
  midiCc,
  nextPlace,
  paramCount,
  paramEnds,
  paramMatches,
  paramTarget,
  provided,
  removeMatches,
  sourceForFootswitch,
  sourceOrdinal,
  whole,
  end,
  type Match,
  type SetControllerOptions,
} from "./helixAssignShared";
import type { WireMap } from "./wireMsgpack";

/** Sets the controller. */
export function setController(
  sections: unknown,
  dsp: unknown,
  gridIndex: unknown,
  paramIndex: unknown,
  params: unknown,
  source: unknown,
  options: SetControllerOptions = {},
): boolean {
  const block = gridBlock(dsp, gridIndex);
  const sourceNumber = sourceOrdinal(source);
  const count = paramCount(params);
  if (
    !(sections instanceof Map) ||
    block === null ||
    sourceNumber === null ||
    !whole(paramIndex) ||
    paramIndex < 0 ||
    count === null ||
    count < 0 ||
    (sourceNumber !== 0 && paramIndex >= count)
  ) {
    return false;
  }
  const min = options.min;
  const max = options.max;
  const cc = options.cc;
  if ((provided(min) && end(min) === null) || (provided(max) && end(max) === null)) return false;
  if (sourceNumber === MIDI_CC_SOURCE && provided(cc) && ccNumber(cc) === null) return false;
  const bySource = assignmentTable(sections, sourceNumber);
  if (bySource === null) return false;
  const matches = paramMatches(bySource).filter((match) => paramTarget(match.inner, block, paramIndex));
  if (sourceNumber === 0) {
    if (matches.length > 0) {
      removeMatches(
        bySource,
        matches.map((match) => [match.sourceIndex, match.position]),
      );
      sections.set(ASSIGNMENTS_SECTION, bySource);
    }
    return true;
  }
  const primary = matches.find((match) => match.sourceIndex === sourceNumber) ?? matches[0] ?? null;
  const positions: [number, number][] = matches
    .filter((match) => match !== primary)
    .map((match) => [match.sourceIndex, match.position]);
  if (primary && primary.sourceIndex !== sourceNumber) {
    positions.push([primary.sourceIndex, primary.position]);
  }
  if (positions.length > 0) removeMatches(bySource, positions);
  const entries = ensureSource(bySource, sourceNumber);
  if (!entries) return false;
  const created = attachTarget({ primary, sourceNumber, entries });
  if (!created) return false;
  const { item, inner } = created;
  const number = midiNumber(sourceNumber, cc, primary, inner);
  const target = buildTarget(inner, dsp, paramIndex);
  const existingMin = end(inner.get(K_MIN));
  const existingMax = end(inner.get(K_MAX));
  const [catalogMin, catalogMax] = paramEnds(params, paramIndex);
  const finalMin = provided(min) ? end(min) : (existingMin ?? catalogMin ?? 0.0);
  const finalMax = provided(max) ? end(max) : (existingMax ?? catalogMax ?? 1.0);
  inner.set(K_SOURCE, sourceNumber);
  inner.set(K_KIND, PARAMETER_KIND);
  inner.set(K_MIN, finalMin);
  inner.set(K_MAX, finalMax);
  inner.set(K_TARGET_TYPE, 0);
  inner.set(K_BLOCK, block);
  inner.set(K_TARGET, target);
  inner.set(K_FLAG, false);
  if (sourceNumber === MIDI_CC_SOURCE) {
    inner.set(K_KIND, number);
    inner.set(K_CC, number);
  } else {
    inner.set(K_KIND, PARAMETER_KIND);
    inner.set(K_CC, 0);
  }
  void item;
  sections.set(ASSIGNMENTS_SECTION, bySource);
  return true;
}

/** Implements the `assignmentTable` helper in the helix assign write module. */
function assignmentTable(sections: Map<unknown, unknown>, source: number): unknown[] | null {
  let bySource = sections.get(ASSIGNMENTS_SECTION);
  if (bySource === null || bySource === undefined) bySource = [];
  if (!Array.isArray(bySource)) return null;
  if (source !== 0 && bySource.length > source && bySource[source] !== null && !Array.isArray(bySource[source])) {
    return null;
  }
  return bySource;
}

/** Attaches the target. */
function attachTarget(input: {
  primary: Match | null;
  sourceNumber: number;
  entries: unknown[];
}): { item: WireMap; inner: WireMap } | null {
  const { primary, sourceNumber, entries } = input;
  if (!primary) {
    const inner: WireMap = new Map();
    const item: WireMap = new Map();
    item.set(K_PLACE, nextPlace(entries));
    item.set(1, inner);
    entries.push(item);
    return { item, inner };
  }
  if (!(primary.inner instanceof Map)) return null;
  const inner = primary.inner;
  if (primary.sourceIndex !== sourceNumber) {
    primary.item.set(K_PLACE, nextPlace(entries));
    entries.push(primary.item);
  }
  return { item: primary.item, inner };
}

/** Implements the `midiNumber` helper in the helix assign write module. */
function midiNumber(sourceNumber: number, cc: unknown, primary: Match | null, inner: WireMap): number | null {
  if (sourceNumber !== MIDI_CC_SOURCE) return null;
  if (provided(cc)) return cc as number;
  if (primary && primary.sourceIndex === MIDI_CC_SOURCE) return midiCc(inner) ?? 0;
  return 0;
}

/** Builds the target. */
function buildTarget(inner: WireMap, dsp: unknown, paramIndex: number): WireMap {
  const oldTarget = inner.get(K_TARGET);
  const target = oldTarget instanceof Map ? oldTarget : new Map();
  target.set(K_TARGET_PATH, dsp);
  target.set(K_TARGET_PARAM, paramIndex);
  target.set(K_TARGET_SETTING, false);
  return target;
}

/** Implements the `assignBypass` helper in the helix assign write module. */
export function assignBypass(
  sections: unknown,
  flat: unknown,
  source: unknown,
  on: unknown = true,
  cc: unknown = null,
): boolean {
  const block = flatBlock(flat);
  const sourceNumber = sourceOrdinal(source);
  if (!(sections instanceof Map) || block === null || sourceNumber === null || typeof on !== "boolean") {
    return false;
  }
  if (sourceNumber === MIDI_CC_SOURCE && on && provided(cc) && ccNumber(cc) === null) {
    return false;
  }
  const bySource = assignmentTable(sections, sourceNumber);
  if (bySource === null) return false;
  const matches = bypassMatches(bySource).filter(
    (match) => whole(match.inner.get(K_BLOCK)) && match.inner.get(K_BLOCK) === block,
  );
  const moving = Boolean(on && sourceNumber);
  const primary = moving ? (matches.find((match) => match.sourceIndex === sourceNumber) ?? matches[0] ?? null) : null;
  let gone = matches.filter((match) => !sourceNumber || match.sourceIndex === sourceNumber);
  if (moving) {
    gone = matches.filter((match) => match !== primary);
    if (primary && primary.sourceIndex !== sourceNumber) gone.push(primary);
  }
  if (gone.length > 0) {
    const removedSources = new Set(gone.map((match) => match.sourceIndex));
    removeMatches(
      bySource,
      gone.map((match) => [match.sourceIndex, match.position]),
    );
    const switches = [...removedSources].filter((source) => footswitchForSource(source) !== null);
    for (const removed of switches) switchRemove(sections, removed, block);
  }
  if (!moving) {
    if (gone.length > 0) sections.set(ASSIGNMENTS_SECTION, bySource);
    return true;
  }
  const entries = ensureSource(bySource, sourceNumber);
  if (!entries) return false;
  const created = attachTarget({ primary, sourceNumber, entries });
  if (!created) return false;
  const { inner } = created;
  inner.set(K_SOURCE, sourceNumber);
  inner.set(K_TARGET_TYPE, 2);
  inner.set(K_BLOCK, block);
  inner.set(K_BYPASS, BYPASS_TARGET);
  inner.set(K_FLAG, false);
  if (sourceNumber === MIDI_CC_SOURCE) {
    let number: number;
    if (provided(cc)) number = cc as number;
    else if (primary) number = midiCc(inner) ?? 0;
    else number = 0;
    inner.set(K_KIND, number);
    inner.set(K_CC, number);
  } else {
    inner.set(K_KIND, 0);
    inner.set(K_CC, 0);
  }
  if (!primary) {
    inner.set(K_MIN, null);
    inner.set(K_MAX, null);
  }
  if (footswitchForSource(sourceNumber) !== null) switchAdd(sections, sourceNumber, block);
  sections.set(ASSIGNMENTS_SECTION, bySource);
  return true;
}

/** Sets the bypass footswitch. */
export function setBypassFootswitch(
  sections: unknown,
  flat: unknown,
  footswitchIndex: unknown,
  on: unknown = true,
): boolean {
  if (typeof on !== "boolean") return false;
  const source = sourceForFootswitch(footswitchIndex);
  if (source === null) return false;
  return assignBypass(sections, flat, source, on);
}

/** Implements the `switchTable` helper in the helix assign write module. */
function switchTable(sections: Map<unknown, unknown>): unknown[] | null {
  const section = sections.get(SWITCH_SECTION);
  if (!(section instanceof Map)) return null;
  let switches = section.get(SWITCHES);
  if (switches === null || switches === undefined) {
    switches = new Array<null>(SOURCE_ARRAY_LENGTH).fill(null);
    section.set(SWITCHES, switches);
  }
  if (!Array.isArray(switches)) return null;
  while (switches.length < SOURCE_ARRAY_LENGTH) switches.push(null);
  return switches;
}

/** Implements the `switchIsBypass` helper in the helix assign write module. */
function switchIsBypass(item: unknown, block: number): boolean {
  if (!(item instanceof Map)) return false;
  const target = item.get(SWITCHED_WHAT);
  if (!(target instanceof Map) || target.get(SWITCHED_ON) !== block) return false;
  if (target.get(0) === 3) return false;
  if (target.get(K_TARGET) instanceof Map || target.get(K_TARGET_SETTING) === true) return false;
  const param = target.get(K_TARGET_PARAM);
  return !(param === true || (whole(param) && param >= 0));
}

/** Implements the `switchAdd` helper in the helix assign write module. */
function switchAdd(sections: Map<unknown, unknown>, source: number, block: number): void {
  const switches = switchTable(sections);
  if (!switches) return;
  let entries = switches[source];
  if (entries === null || entries === undefined) {
    entries = [];
    switches[source] = entries;
  }
  if (!Array.isArray(entries)) return;
  if (entries.some((item) => switchIsBypass(item, block))) return;
  entries.push(
    new Map<unknown, unknown>([
      [10, 0],
      [
        SWITCHED_WHAT,
        new Map<unknown, unknown>([
          [0, SWITCH_ON_BLOCK_KIND],
          [SWITCHED_ON, block],
        ]),
      ],
    ]),
  );
}

/** Implements the `switchRemove` helper in the helix assign write module. */
function switchRemove(sections: Map<unknown, unknown>, source: number, block: number): void {
  const section = sections.get(SWITCH_SECTION);
  if (!(section instanceof Map)) return;
  const switches = section.get(SWITCHES);
  if (!Array.isArray(switches) || source < 0 || source >= switches.length) return;
  const entries = switches[source];
  if (!Array.isArray(entries)) return;
  const kept = entries.filter((item) => !switchIsBypass(item, block));
  entries.splice(0, entries.length, ...kept);
  if (entries.length === 0) switches[source] = null;
}

/** True when one assignment item targets this block. */
function assignmentItemTargets(item: unknown, block: number): boolean {
  if (!(item instanceof Map)) return false;
  const inner = item.get(1);
  return inner instanceof Map && inner.get(K_BLOCK) === block;
}

/** Removes every controller/bypass assignment of one block from the source table. */
function clearAssignmentSources(bySource: unknown[], block: number): number {
  let removed = 0;
  bySource.forEach((entries, sourceIndex) => {
    if (sourceIndex === 0 || !Array.isArray(entries)) return;
    const kept = entries.filter((item) => !assignmentItemTargets(item, block));
    removed += entries.length - kept.length;
    entries.splice(0, entries.length, ...kept);
    if (entries.length === 0) bySource[sourceIndex] = null;
  });
  return removed;
}

/** Removes the switch-table entries that mirror a block's bypass assignments. */
function clearSwitchEntries(sections: Map<unknown, unknown>, block: number): number {
  const section = sections.get(SWITCH_SECTION);
  if (!(section instanceof Map)) return 0;
  const switches = section.get(SWITCHES);
  if (!Array.isArray(switches)) return 0;
  let removed = 0;
  switches.forEach((entries, source) => {
    if (!Array.isArray(entries)) return;
    const before = entries.length;
    switchRemove(sections, source, block);
    removed += before - entries.length;
  });
  return removed;
}

/** Removes every controller and bypass assignment that targets one block; returns how many were removed. */
export function clearBlockAssignments(sections: unknown, block: unknown): number {
  if (!(sections instanceof Map) || !whole(block)) return 0;
  const bySource = sections.get(ASSIGNMENTS_SECTION);
  const assigned = Array.isArray(bySource) ? clearAssignmentSources(bySource, block) : 0;
  return assigned + clearSwitchEntries(sections as Map<unknown, unknown>, block);
}
