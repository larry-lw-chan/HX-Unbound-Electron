"""Controller and footswitch assignments in a Helix preset's ``sections`` map.

This is a read/edit layer for the two tables of a decoded ``l6-helix`` preset
(see :mod:`helix_blob`), not another protocol client.  Section 4 is an array
indexed by controller-source ordinal: entry 1 belongs to Expression Pedal 1,
entry 6 to Footswitch 1 (on a Helix Floor), 18 to MIDI CC and 19 to Snapshots.
A non-empty entry is a list of ``{0: place-in-table, 1: assignment}`` maps.

Inside an assignment, the important fields are:

====  ===========================================================
0     source ordinal (repeated inside the map)
1     4 for a parameter assignment, the CC number under MIDI
2, 3  the ends of the controller's travel, in the parameter's units
4     0 for a parameter, 1 for a global/setting target, 2 for bypass
5     block, as a flattened slot: dsp * 20 + grid index (0..39 on Floor)
6     parameter target {28: dsp, 29: parameter, 41: model-setting flag}
7     0, or the CC number for MIDI
8     global-target index (e.g. a Variax model switched by snapshots)
9     5 for a bypass assignment - its presence is what makes it a bypass
13    false
====  ===========================================================

The shape is decided by what the assignment points at (key 9, key 6, key 8),
never by key 1.  Under MIDI key 1 is the CC for a parameter as well as for a
bypass; under every other source it is the constant 4 for a parameter and 0
for a bypass.  Key 0 of the *entry* is only its place in that controller's
table, not a block number.

Section 3, key 8 is the footswitch table, indexed the same way.  A switch's
entry is a list of things it switches; each item has key 11 holding a target
map with key 8 for the flattened block.  A footswitch bypass normally lives
only there.  This module writes both places when a footswitch bypass is set,
and leaves the switch table alone for parameter assignments (the shape of a
switch's parameter entry has not been established here).

The API is deliberately small and boolean: mutators return False when their
input cannot be represented rather than raising or half-applying a change.
They accept plain dict/list sections, such as the ones ``helix_blob.decode``
returns, and mutate them in place.  Nothing here touches a device.
"""
from __future__ import annotations

import math

# ---- document layout ---------------------------------------------------------------------------------------------

ASSIGNMENTS_SECTION = 4
SWITCH_SECTION = 3
SWITCHES = 8
SWITCHED_WHAT = 11
SWITCHED_ON = 8

K_PLACE = 0
K_SOURCE = 0                   # inside an assignment
K_KIND = 1                     # 4 for a parameter; a CC number under MIDI
K_MIN, K_MAX = 2, 3
K_TARGET_TYPE = 4              # 0 parameter, 1 global/setting, 2 bypass
K_BLOCK = 5
K_TARGET = 6
K_CC = 7
K_GLOBAL = 8
K_BYPASS = 9
K_FLAG = 13

K_TARGET_PATH, K_TARGET_PARAM, K_TARGET_SETTING = 28, 29, 41
BYPASS_TARGET = 5              # the value of key 9 in every bypass example

#: Parameter assignments use 4 at key 1 under every non-MIDI source.
PARAMETER_KIND = 4

# ---- Helix Floor source ordinals ---------------------------------------------------------------------------------

DSP_COUNT = 2
GRID_SIZE = 20
MAX_BLOCK = DSP_COUNT * GRID_SIZE - 1
MAX_SOURCE = 19

EXPRESSION_1, EXPRESSION_2, EXPRESSION_3 = 1, 2, 3
VARIAX_VOLUME, VARIAX_TONE = 4, 5
FOOTSWITCH_FIRST_SOURCE = 6    # Footswitch 1
FOOTSWITCH_LAST_SOURCE = 16    # Footswitch 11; ordinal 17 is the reserved FS12/Tap
FOOTSWITCH_COUNT = 11
MIDI_CC_SOURCE = 18
SNAPSHOTS_SOURCE = 19
FOOTSWITCH_FIRST_INDEX, FOOTSWITCH_LAST_INDEX = 1, 11

# The footswitches' own section-3 table has the same 20 slots as section 4.
_SOURCE_ARRAY_LENGTH = 20
# Key 0 inside a switch target: 1 and 2 name a block, 3 names no block.  The
# exact distinction between 1 and 2 has not been confirmed, so new bypass
# entries use the value the tonepush switch-table fixture uses.
_SWITCH_ON_BLOCK_KIND = 1


def source_for_footswitch(n) -> int | None:
    """The Helix Floor source ordinal for footswitch 1..11 (FS1 is 6), else None."""
    if _whole(n) and FOOTSWITCH_FIRST_INDEX <= n <= FOOTSWITCH_LAST_INDEX:
        return n + FOOTSWITCH_FIRST_SOURCE - 1
    return None


def footswitch_for_source(source) -> int | None:
    """The Helix Floor footswitch number 1..11 for a source ordinal, else None."""
    if _whole(source) and FOOTSWITCH_FIRST_SOURCE <= source <= FOOTSWITCH_LAST_SOURCE:
        return source - FOOTSWITCH_FIRST_SOURCE + 1
    return None


# ---- small validators ---------------------------------------------------------------------------------------------

def _whole(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _end(value) -> float | None:
    """A travel end: a finite number, or a switch's boolean as 0.0/1.0."""
    if isinstance(value, bool):
        return float(value)
    if isinstance(value, (int, float)) and math.isfinite(value):
        return float(value)
    return None


def _cc(value) -> int | None:
    return value if _whole(value) and 0 <= value <= 127 else None


def _grid(dsp, grid_index) -> int | None:
    if _whole(dsp) and 0 <= dsp < DSP_COUNT and _whole(grid_index) \
            and 0 <= grid_index < GRID_SIZE:
        return dsp * GRID_SIZE + grid_index
    return None


def _block(flat_block) -> int | None:
    return flat_block if _whole(flat_block) and 0 <= flat_block <= MAX_BLOCK else None


def _source(source) -> int | None:
    return source if _whole(source) and 0 <= source <= MAX_SOURCE else None


def _param_count(params) -> int | None:
    """The number of parameters, from an int, a metadata list, or None (unknown)."""
    if params is None:
        return None
    if _whole(params):
        return params if params >= 0 else -1
    if isinstance(params, (list, tuple)):
        return len(params)
    return -1


def _param_ends(params, index):
    """The catalog's own travel for a parameter, when its metadata carries one."""
    if not isinstance(params, (list, tuple)) or not 0 <= index < len(params):
        return None, None
    meta = params[index]
    if not isinstance(meta, dict):
        return None, None
    return _end(meta.get('min')), _end(meta.get('max'))


def _midi_cc(inner):
    """The CC of a MIDI assignment: key 1 first (confirmed), key 7 as a fallback."""
    if not isinstance(inner, dict):
        return None
    for key in (K_KIND, K_CC):
        value = _cc(inner.get(key))
        if value is not None:
            return value
    return None


def _param_target(inner, flat_block, param_index) -> bool:
    """Is this assignment the ordinary parameter (not model setting) requested?"""
    if not isinstance(inner, dict) or K_BYPASS in inner:
        return False
    target = inner.get(K_TARGET)
    if not isinstance(target, dict) or target.get(K_TARGET_SETTING) is True:
        return False
    return _whole(inner.get(K_BLOCK)) and inner.get(K_BLOCK) == flat_block \
        and _whole(target.get(K_TARGET_PARAM)) and target.get(K_TARGET_PARAM) == param_index


def _param_matches(by_source):
    """Every (source index, list position, item, inner) for a parameter assignment."""
    for source_index, entries in enumerate(by_source):
        if source_index == 0 or not isinstance(entries, list):
            continue
        for position, item in enumerate(entries):
            if not isinstance(item, dict):
                continue
            inner = item.get(1)
            if isinstance(inner, dict) and K_BYPASS in inner:
                continue
            yield source_index, position, item, inner


def _bypass_matches(by_source):
    """Every (source index, list position, item, inner) for a bypass assignment."""
    for source_index, entries in enumerate(by_source):
        if source_index == 0 or not isinstance(entries, list):
            continue
        for position, item in enumerate(entries):
            if not isinstance(item, dict):
                continue
            inner = item.get(1)
            if isinstance(inner, dict) and K_BYPASS in inner:
                yield source_index, position, item, inner


def _remove(by_source, positions) -> None:
    """Delete (source index, list position) pairs, newest position first, and empty the lists left over."""
    by_list = {}
    for source_index, position in positions:
        by_list.setdefault(source_index, []).append(position)
    for source_index, places in by_list.items():
        entries = by_source[source_index]
        for position in sorted(places, reverse=True):
            if 0 <= position < len(entries):
                del entries[position]
        if not entries:
            by_source[source_index] = None


def _ensure_source(by_source, source):
    """The list for one source, creating/padding the table and the slot as needed."""
    if len(by_source) < _SOURCE_ARRAY_LENGTH:
        by_source.extend([None] * (_SOURCE_ARRAY_LENGTH - len(by_source)))
    if len(by_source) <= source:
        by_source.extend([None] * (source + 1 - len(by_source)))
    entries = by_source[source]
    if entries is None:
        entries = []
        by_source[source] = entries
    return entries if isinstance(entries, list) else None


def _next_place(entries) -> int:
    """A free place-in-table value: one past the largest in use."""
    places = [item.get(K_PLACE) for item in entries
              if isinstance(item, dict) and _whole(item.get(K_PLACE))
              and item.get(K_PLACE) >= 0]
    return max(places, default=-1) + 1


# ---- public reads -------------------------------------------------------------------------------------------------

def parse(sections) -> list[dict]:
    """Every assignment in section 4, in source/table order.

    Each dict has: ``kind`` ('param', 'bypass' or 'global'), ``source`` (ordinal),
    ``block`` (flattened slot), ``dsp``, ``grid``, ``param`` (index from key 29
    or None), ``setting`` (the key-41 model-setting flag), ``min``, ``max``,
    ``cc`` (only under MIDI, otherwise None), ``bypass`` (the key-9 target for
    a bypass, otherwise None), ``global`` (the key-8 target, otherwise None),
    ``place`` (the entry's key 0) and ``entry`` (the key-1 assignment map).

    Malformed entries are skipped, not guessed at.  Source ordinal 0 is
    "nothing" and is never returned.
    """
    found = []
    if not isinstance(sections, dict):
        return found
    by_source = sections.get(ASSIGNMENTS_SECTION)
    if not isinstance(by_source, list):
        return found
    for source, entries in enumerate(by_source):
        if source == 0 or not isinstance(entries, list):
            continue
        for item in entries:
            if not isinstance(item, dict):
                continue
            inner = item.get(1)
            if not isinstance(inner, dict):
                continue
            block = inner.get(K_BLOCK)
            if not _whole(block) or block < 0:
                continue
            target = inner.get(K_TARGET)
            setting = isinstance(target, dict) and target.get(K_TARGET_SETTING) is True
            bypass = inner.get(K_BYPASS) if K_BYPASS in inner else None
            global_target = inner.get(K_GLOBAL) if K_GLOBAL in inner else None
            if K_BYPASS in inner:
                if not _whole(bypass) or bypass < 0:
                    continue
                kind, param = 'bypass', None
            elif isinstance(target, dict) and _whole(target.get(K_TARGET_PARAM)) \
                    and target.get(K_TARGET_PARAM) >= 0:
                kind, param = 'param', target.get(K_TARGET_PARAM)
            elif K_GLOBAL in inner and _whole(global_target) and global_target >= 0:
                kind, param = 'global', None
            else:
                continue
            path = target.get(K_TARGET_PATH) if isinstance(target, dict) else None
            dsp = path if _whole(path) and 0 <= path < DSP_COUNT else block // GRID_SIZE
            found.append({
                'kind': kind,
                'source': source,
                'block': block,
                'dsp': dsp,
                'grid': block % GRID_SIZE,
                'param': param,
                'setting': setting,
                'min': _end(inner.get(K_MIN)) if _end(inner.get(K_MIN)) is not None else 0.0,
                'max': _end(inner.get(K_MAX)) if _end(inner.get(K_MAX)) is not None else 1.0,
                'cc': _midi_cc(inner) if source == MIDI_CC_SOURCE else None,
                'bypass': bypass,
                'global': global_target,
                'place': item.get(K_PLACE),
                'entry': inner,
            })
    return found


def for_block(sections, flat_block) -> list[dict]:
    """The parsed assignments acting on one flattened block (0..39 on a Floor)."""
    block = _block(flat_block)
    if block is None:
        return []
    return [item for item in parse(sections) if item['block'] == block]


def controls_for(sections, dsp, grid_index, param_count) -> dict[int, dict]:
    """The parameter controls of one grid place, ready to merge into session state.

    Returns one entry for every parameter index in ``0 .. param_count - 1``.
    A controlled parameter carries the source ordinal as ``controller``, its
    own ``min``/``max`` travel, and the MIDI ``cc`` (0 when not MIDI).  An
    unassigned parameter has ``controller`` 0.  Model-setting (key 41)
    assignments are not parameters and are left out.  Invalid arguments
    return ``{}``.

    ``param_count`` may be the count or the model's parameter list.
    """
    count = _param_count(param_count)
    block = _grid(dsp, grid_index)
    if block is None or count is None or count < 0:
        return {}
    controls = {index: {'controller': 0, 'min': 0.0, 'max': 1.0, 'cc': 0}
                for index in range(count)}
    for assignment in parse(sections):
        if assignment['kind'] != 'param' or assignment['setting']:
            continue
        if assignment['block'] != block:
            continue
        index = assignment['param']
        if index is None or not 0 <= index < count:
            continue
        controls[index] = {
            'controller': assignment['source'],
            'min': assignment['min'],
            'max': assignment['max'],
            'cc': assignment['cc'] if assignment['cc'] is not None else 0,
        }
    return controls


# ---- source 4 writes ----------------------------------------------------------------------------------------------

def set_controller(sections, dsp, grid_index, param_index, params, source,
                   min=None, max=None, cc=None) -> bool:
    """Put the ordinary parameter ``param_index`` under ``source``; 0 removes it.

    The parameter is ``dsp * 20 + grid_index``'s index ``param_index``.  One
    target has one controller: an existing assignment for the same target is
    reshaped and moved (its other fields are kept) rather than duplicated.
    Assignments for other targets are untouched.  ``source`` is a Helix Floor
    ordinal 1..19 (0 removes; 18 is MIDI CC, 19 Snapshots).

    ``params`` is the model's parameter list (its length bounds the index, and
    a dict's min/max may supply a new assignment's travel) or an int count;
    None skips the count check.  A missing end keeps an existing assignment's
    end, else the catalog's, else 0 and 1.  Under a MIDI source, a missing
    ``cc`` keeps an existing MIDI CC, else starts at 0.  Other sources always
    write 4 at key 1.  Returns False, changing nothing, on invalid input.
    """
    block = _grid(dsp, grid_index)
    source = _source(source)
    count = _param_count(params)
    if not isinstance(sections, dict) or block is None or source is None \
            or not _whole(param_index) or param_index < 0 \
            or count is None or count < 0 or (source and param_index >= count):
        return False
    if any(value is not None and _end(value) is None for value in (min, max)):
        return False
    if source == MIDI_CC_SOURCE and cc is not None and _cc(cc) is None:
        return False

    by_source = sections.get(ASSIGNMENTS_SECTION)
    if by_source is None:
        by_source = []
    if not isinstance(by_source, list):
        return False
    if source and len(by_source) > source and by_source[source] is not None \
            and not isinstance(by_source[source], list):
        return False

    matches = [match for match in _param_matches(by_source)
               if _param_target(match[3], block, param_index)]
    if not source:
        if matches:
            _remove(by_source, [(match[0], match[1]) for match in matches])
            sections[ASSIGNMENTS_SECTION] = by_source
        return True

    # Keep the assignment already in the destination source if there is one;
    # otherwise move the first match.  Every other duplicate goes.
    primary = next((match for match in matches if match[0] == source), matches[0] if matches else None)
    positions = [(match[0], match[1]) for match in matches if match is not primary]
    if primary is not None and primary[0] != source:
        positions.append((primary[0], primary[1]))
    if positions:
        _remove(by_source, positions)

    entries = _ensure_source(by_source, source)
    if entries is None:
        return False
    if primary is None:
        inner = {}
        item = {K_PLACE: _next_place(entries), 1: inner}
        entries.append(item)
    else:
        item, inner = primary[2], primary[3]
        if not isinstance(inner, dict):
            return False
        if primary[0] != source:
            item[K_PLACE] = _next_place(entries)
            entries.append(item)

    if source == MIDI_CC_SOURCE:
        if cc is not None:
            number = cc
        elif primary is not None and primary[0] == MIDI_CC_SOURCE:
            old_cc = _midi_cc(inner)
            number = old_cc if old_cc is not None else 0
        else:
            number = 0

    old_target = inner.get(K_TARGET)
    target = old_target if isinstance(old_target, dict) else {}
    target[K_TARGET_PATH] = dsp
    target[K_TARGET_PARAM] = param_index
    target[K_TARGET_SETTING] = False

    existing_min = _end(inner.get(K_MIN))
    existing_max = _end(inner.get(K_MAX))
    catalog_min, catalog_max = _param_ends(params, param_index)
    inner[K_SOURCE] = source
    inner[K_KIND] = 4
    inner[K_MIN] = _end(min) if min is not None else (
        existing_min if existing_min is not None else (
            catalog_min if catalog_min is not None else 0.0))
    inner[K_MAX] = _end(max) if max is not None else (
        existing_max if existing_max is not None else (
            catalog_max if catalog_max is not None else 1.0))
    inner[K_TARGET_TYPE] = 0
    inner[K_BLOCK] = block
    inner[K_TARGET] = target
    inner[K_FLAG] = False
    if source == MIDI_CC_SOURCE:
        inner[K_KIND] = inner[K_CC] = number
    else:
        inner[K_KIND] = 4
        inner[K_CC] = 0

    sections[ASSIGNMENTS_SECTION] = by_source
    return True


def assign_bypass(sections, flat_block, source, on=True, cc=None) -> bool:
    """Give a block's bypass to ``source`` (or take it away with ``on=False``).

    A bypass is the assignment with key 9 present and 5 as its target.  It is
    stored in section 4 and, for a footswitch source (6..16), mirrored in that
    footswitch's section 3 list as a target with key 8 naming the block.  A
    new bypass has no travel (min/max None), type 2 at key 4, and key 1 is the
    CC under MIDI (source 18) or 0 otherwise.  Under MIDI a missing ``cc``
    keeps an existing MIDI bypass's CC, else starts at 0.

    ``on=True`` keeps one bypass per block: an existing bypass elsewhere is
    removed.  ``on=False`` removes this block's bypass from that source only;
    ``source=0`` always removes it from every source.  Returns False, changing
    nothing, on invalid input.
    """
    block = _block(flat_block)
    source = _source(source)
    if not isinstance(sections, dict) or block is None or source is None \
            or not isinstance(on, bool):
        return False
    if source == MIDI_CC_SOURCE and on and source and cc is not None and _cc(cc) is None:
        return False

    by_source = sections.get(ASSIGNMENTS_SECTION)
    if by_source is None:
        by_source = []
    if not isinstance(by_source, list):
        return False
    if source and len(by_source) > source and by_source[source] is not None \
            and not isinstance(by_source[source], list):
        return False

    matches = [match for match in _bypass_matches(by_source)
               if _whole(match[3].get(K_BLOCK)) and match[3].get(K_BLOCK) == block]
    moving = bool(on and source)
    if moving:
        primary = next((match for match in matches if match[0] == source),
                       matches[0] if matches else None)
    else:
        primary = None
    gone = [match for match in matches if not source or match[0] == source]
    if moving:
        gone = [match for match in matches if match is not primary]
        if primary is not None and primary[0] != source:
            gone.append(primary)

    if gone:
        removed_sources = {match[0] for match in gone}
        _remove(by_source, [(match[0], match[1]) for match in gone])
        for removed_source in removed_sources:
            if footswitch_for_source(removed_source) is not None:
                _switch_remove(sections, removed_source, block)

    if not moving:
        if gone:
            sections[ASSIGNMENTS_SECTION] = by_source
        return True

    entries = _ensure_source(by_source, source)
    if entries is None:
        return False
    if primary is None:
        inner = {}
        item = {K_PLACE: _next_place(entries), 1: inner}
        entries.append(item)
    else:
        item, inner = primary[2], primary[3]
        if not isinstance(inner, dict):
            return False
        if primary[0] != source:
            item[K_PLACE] = _next_place(entries)
            entries.append(item)

    inner[K_SOURCE] = source
    inner[K_TARGET_TYPE] = 2
    inner[K_BLOCK] = block
    inner[K_BYPASS] = BYPASS_TARGET
    inner[K_FLAG] = False
    if source == MIDI_CC_SOURCE:
        if cc is not None:
            number = cc
        elif primary is not None:
            number = _midi_cc(inner) if _midi_cc(inner) is not None else 0
        else:
            number = 0
        inner[K_KIND] = inner[K_CC] = number
    else:
        inner[K_KIND] = inner[K_CC] = 0
    if primary is None:
        inner[K_MIN] = inner[K_MAX] = None

    if footswitch_for_source(source) is not None:
        _switch_add(sections, source, block)
    sections[ASSIGNMENTS_SECTION] = by_source
    return True


def set_bypass_footswitch(sections, flat_block, footswitch_index, on=True) -> bool:
    """Toggle a block's bypass on Helix Floor footswitch 1..11 (source 6..16)."""
    if not isinstance(on, bool):
        return False
    source = source_for_footswitch(footswitch_index)
    if source is None:
        return False
    return assign_bypass(sections, flat_block, source, on)


# ---- section 3: the footswitches' own list of what they switch ----------------------------------------------------

def _switch_table(sections):
    """The section-3 switches array (20 slots), or None when there is no usable section 3."""
    section = sections.get(SWITCH_SECTION)
    if not isinstance(section, dict):
        return None
    switches = section.get(SWITCHES)
    if switches is None:
        switches = [None] * _SOURCE_ARRAY_LENGTH
        section[SWITCHES] = switches
    if not isinstance(switches, list):
        return None
    if len(switches) < _SOURCE_ARRAY_LENGTH:
        switches.extend([None] * (_SOURCE_ARRAY_LENGTH - len(switches)))
    return switches


def _switch_is_bypass(item, flat_block) -> bool:
    if not isinstance(item, dict):
        return False
    target = item.get(SWITCHED_WHAT)
    if not isinstance(target, dict) or target.get(SWITCHED_ON) != flat_block:
        return False
    if target.get(0) == 3:
        return False
    if isinstance(target.get(K_TARGET), dict) or target.get(K_TARGET_SETTING) is True:
        return False
    param = target.get(K_TARGET_PARAM)
    # In the wire's switch list 29 is a flag (false for a bypass); a numeric
    # value would be a parameter index.  Either way it is not a bypass.
    return not (param is True or (_whole(param) and param >= 0))


def _switch_add(sections, source, flat_block) -> None:
    """Idempotently list this block on this footswitch; a missing section 3 is left absent."""
    switches = _switch_table(sections)
    if switches is None:
        return
    entries = switches[source]
    if entries is None:
        entries = []
        switches[source] = entries
    if not isinstance(entries, list):
        return
    if any(_switch_is_bypass(item, flat_block) for item in entries):
        return
    entries.append({10: 0, SWITCHED_WHAT: {0: _SWITCH_ON_BLOCK_KIND, SWITCHED_ON: flat_block}})


def _switch_remove(sections, source, flat_block) -> None:
    """Take this block out of a footswitch list, pruning an empty list to None."""
    section = sections.get(SWITCH_SECTION)
    if not isinstance(section, dict):
        return
    switches = section.get(SWITCHES)
    if not isinstance(switches, list) or not 0 <= source < len(switches):
        return
    entries = switches[source]
    if not isinstance(entries, list):
        return
    entries[:] = [item for item in entries if not _switch_is_bypass(item, flat_block)]
    if not entries:
        switches[source] = None
