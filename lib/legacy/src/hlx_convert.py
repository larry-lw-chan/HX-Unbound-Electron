"""Pure-Python HX Edit ``.hlx`` export and live edit-plan conversion.

The Workbench's live session needs two directions between HX Edit's symbolic
``.hlx`` JSON and the Floor's ``l6-helix`` edit buffer:

* export: the edit buffer's blocks become a symbolic preset document;
* plan: a document becomes the model, value and bypass edits the live session
  applies through the unit's ordinary edit commands.

Rebuilding a complete edit-buffer blob from symbolic data is not accepted by the
pedal, so a plan is deliberately not a blob rewrite. The model names, ranges
and categories come from HX Edit's own resources through :mod:`hlx_models`.
"""
from __future__ import annotations

from dataclasses import dataclass, field
import json
import math
import struct
from pathlib import Path

import helix_blob
from hlx_models import Catalog, CatalogError


class HlxConvertError(ValueError):
    pass


# The Helix Floor's HX Edit profile.
HELIX_FLOOR_DEVICE = 0x210001

# Wire keys used by a preset document and its snapshots.
K_GRID = 22
K_KIND, K_BODY = 19, 20
K_MODEL_REF, K_MODEL, K_PAIRED_MODEL = 24, 25, 26
K_TYPE_TAG, K_ENABLED, K_VALUES, K_PAIRED_VALUES = 9, 10, 11, 12
K_INLINE_MODEL, K_ATTACH, K_JUNCTION_MODEL, K_JUNCTION_SNAPSHOTS = 8, 13, 8, 18
K_SPLIT_BODY, K_JOIN_BODY = 15, 17
K_SNAPSHOT_SECTION, K_SNAPSHOTS = 10, 10
K_SNAPSHOT_VALID, K_SNAPSHOT_SLOTS = 0, 3
K_SNAPSHOT_NAME, K_SNAPSHOT_TEMPO, K_SNAPSHOT_NAMED = 4, 5, 14
K_SETTINGS, K_TEMPO = 5, 16
K_VALUES_ARRAY = 4


def _f32(value):
    try:
        return struct.unpack("f", struct.pack("f", float(value)))[0]
    except (OverflowError, struct.error) as error:
        raise HlxConvertError(f"number is not representable as a 32-bit float: {value}") from error


def _uint(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


def _number(value):
    """A JSON boolean or number as the float the wire carries (None for other shapes)."""
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return _f32(value)
    return None


def _read_values(array):
    if not isinstance(array, dict) or not isinstance(array.get(K_VALUES_ARRAY), list):
        return ()
    values = []
    for item in array[K_VALUES_ARRAY]:
        value = _number(item)
        if value is None:
            raise HlxConvertError("a parameter value is not numeric")
        values.append(value)
    return tuple(values)


@dataclass(frozen=True)
class _Slot:
    index: int
    dsp: int
    local: int
    raw: object

    def _raw(self):
        return self.raw if isinstance(self.raw, dict) else {}

    @property
    def kind(self):
        value = self._raw().get(K_KIND)
        return value if isinstance(value, int) and not isinstance(value, bool) else -1

    def body(self):
        value = self._raw().get(K_BODY)
        return value if isinstance(value, dict) else None

    def junction_body(self):
        body = self.body()
        if self.kind == 2:
            value = body.get(K_SPLIT_BODY) if body else None
        elif self.kind == 3:
            value = body.get(K_JOIN_BODY) if body else None
        else:
            value = None
        return value if isinstance(value, dict) else None

    def _model_body(self):
        return self.junction_body() if self.kind in (2, 3) else self.body()

    def model_id(self):
        body = self._model_body()
        if not isinstance(body, dict):
            return None
        reference = body.get(K_MODEL_REF)
        if isinstance(reference, dict) and _uint(reference.get(K_MODEL)) is not None:
            return reference[K_MODEL]
        return _uint(body.get(K_INLINE_MODEL))

    def paired_id(self):
        body = self.body()
        reference = body.get(K_MODEL_REF) if isinstance(body, dict) else None
        return _uint(reference.get(K_PAIRED_MODEL)) if isinstance(reference, dict) else None

    def values(self):
        body = self.body()
        if not isinstance(body, dict):
            return ()
        array = body.get(K_VALUES)
        if array is None:
            array = body.get(helix_blob.ENTRY_VALUES)
        return _read_values(array)

    def paired_values(self):
        body = self.body()
        return _read_values(body.get(K_PAIRED_VALUES)) if isinstance(body, dict) else ()

    def enabled(self):
        body = self.body()
        return body.get(K_ENABLED, True) is True if isinstance(body, dict) else False


@dataclass
class _Lane:
    branch: int
    blocks: list
    start: int
    end: int


@dataclass
class _Path:
    input: int | None = None
    output: int | None = None
    split: int | None = None
    join: int | None = None
    head: list = field(default_factory=list)
    lanes: list = field(default_factory=list)
    tail: list = field(default_factory=list)

    def row_base(self, branch):
        if branch > 0:
            for lane in self.lanes:
                if lane.branch == branch:
                    return lane.start
            return self.split + 1 if self.split is not None else None
        if self.input is not None:
            return self.input + 1
        if self.head:
            return self.head[0]
        if self.lanes:
            return self.lanes[0].start
        return None


class _Preset:
    """The parts of hx-proto's parsed preset the converter needs."""

    def __init__(self, sections):
        self.sections = sections
        self.slots = []
        self.bases = {}
        offset = 0
        for dsp in helix_blob.SECTION_DSP:
            section = sections.get(dsp)
            grid = section.get(K_GRID) if isinstance(section, dict) else None
            if not isinstance(grid, list):
                continue
            self.bases[dsp] = offset
            for local, raw in enumerate(grid):
                self.slots.append(_Slot(offset + local, dsp, local, raw))
            offset += len(grid)
        if not self.slots:
            raise HlxConvertError("the blob is not a parseable l6-helix document")
        self.paths = self._build_layout()

    def _build_layout(self):
        paths, main, lower = [], [], []
        past_split = False
        for slot in self.slots:
            kind = slot.kind
            if kind == 0:
                paths.append(_Path(input=slot.index))
                main.append([])
                lower.append([])
                past_split = False
            elif kind == 1:
                if paths:
                    paths[-1].output = slot.index
            elif kind == 2:
                if paths:
                    paths[-1].split = slot.index
                past_split = True
            elif kind == 3:
                if paths:
                    paths[-1].join = slot.index
            elif kind in (6, 7) and slot.model_id() is not None and paths:
                (lower if past_split else main)[-1].append(slot.index)

        for number, path in enumerate(paths):
            straight, branch = main[number], lower[number]
            if path.split is None or not branch:
                path.head = list(straight)
                continue
            split_at = self.attach_of(path.split)
            if split_at is None:
                split_at = path.input if path.input is not None else 0
            join_at = self.attach_of(path.join) if path.join is not None else None
            cutoff = len(self.slots) if join_at is None else join_at
            path.head = [position for position in straight if position < split_at]
            path.tail = [position for position in straight if position >= cutoff]
            upper = [position for position in straight if split_at <= position < cutoff]
            path.lanes = [
                _Lane(0, upper, split_at, min(cutoff, len(self.slots))),
                _Lane(1, list(branch), (path.split + 1) if path.split is not None else 0,
                      path.join if path.join is not None else len(self.slots)),
            ]
        return paths

    def _junction(self, position):
        if not isinstance(position, int) or not 0 <= position < len(self.slots):
            return None
        return self.slots[position].junction_body()

    def local_attach_of(self, position):
        body = self._junction(position)
        return _uint(body.get(K_ATTACH)) if body else None

    def attach_of(self, position):
        local = self.local_attach_of(position)
        if local is None:
            return None
        slot = self.slots[position]
        base = self.bases.get(slot.dsp)
        if base is None or local >= len(helix_blob.grid(self.sections, slot.dsp)):
            return None
        return base + local

    def junction_model(self, position):
        body = self._junction(position)
        return _uint(body.get(K_JUNCTION_MODEL)) if body else None

    def junction_switchable(self, position):
        body = self._junction(position)
        return bool(body and body.get(K_JUNCTION_SNAPSHOTS) is True)

    def slot_of(self, path_number, branch, position):
        if not isinstance(path_number, int) or not 0 <= path_number < len(self.paths):
            return None
        base = self.paths[path_number].row_base(branch)
        return base + position if base is not None else None

    def position_of(self, path_number, slot):
        if not isinstance(path_number, int) or not 0 <= path_number < len(self.paths):
            return None
        path = self.paths[path_number]
        for lane in path.lanes:
            if lane.branch > 0 and lane.start <= slot < lane.end:
                return lane.branch, slot - lane.start
        base = path.row_base(0)
        return (0, slot - base) if base is not None and slot >= base else None

    def tempo(self):
        section = self.sections.get(K_SETTINGS)
        value = section.get(K_TEMPO) if isinstance(section, dict) else None
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return None
        return _f32(value)

    def snapshots(self):
        section = self.sections.get(K_SNAPSHOT_SECTION)
        entries = section.get(K_SNAPSHOTS) if isinstance(section, dict) else None
        if not isinstance(entries, list):
            return []
        snapshots = []
        for entry in entries:
            if not isinstance(entry, dict):
                snapshots.append({'name': '', 'tempo': None, 'valid': False, 'named': False, 'enabled': []})
                continue
            name = entry.get(K_SNAPSHOT_NAME)
            if isinstance(name, (bytes, bytearray)):
                name = bytes(name).decode('utf-8', 'replace')
            name = str(name).split('\0', 1)[0] if isinstance(name, str) else ''
            elapsed = entry.get(K_SNAPSHOT_TEMPO)
            elapsed = _f32(elapsed) if isinstance(elapsed, (int, float)) and not isinstance(elapsed, bool) else None
            enabled = []
            for pair in entry.get(K_SNAPSHOT_SLOTS) or []:
                enabled.append(pair[1] if isinstance(pair, list) and len(pair) > 1
                               and isinstance(pair[1], bool) else None)
            snapshots.append({'name': name, 'tempo': elapsed, 'valid': entry.get(K_SNAPSHOT_VALID) is True,
                              'named': entry.get(K_SNAPSHOT_NAMED) is True, 'enabled': enabled})
        return snapshots


def _catalog(resources):
    try:
        return Catalog(resources)
    except CatalogError as error:
        raise HlxConvertError(f"catalog: {error}") from error


def _decode_blob(blob, *, template=False):
    try:
        _magic, sections = helix_blob.decode(blob)
    except helix_blob.BlobError as error:
        what = 'the live edit buffer' if template else 'the blob'
        raise HlxConvertError(f"{what} is not a parseable l6-helix document") from error
    return _Preset(sections)


def _block_node(slot, model, values, catalog, skipped):
    symbol = catalog.symbol(model)
    if symbol is None:
        skipped.append(f"model {model}: no symbol in the catalog")
        return None
    block = {
        '@model': symbol.model or symbol.symbol,
        '@enabled': bool(slot.enabled()),
        '@slot': slot.index,
    }
    if symbol.symbol.endswith('Stereo'):
        block['@stereo'] = True
    unnamed = []
    for index, value in enumerate(values):
        param = catalog.param(model, index)
        if param is None:
            unnamed.append(value)
        else:
            block[param.id] = value >= 0.5 if param.kind == 'bool' else value
    if unnamed:
        skipped.append(f"{symbol.symbol}: {len(unnamed)} value(s) the catalog does not name, kept as @unnamed")
        block['@unnamed'] = unnamed
    return block


def _endpoint(path_number, input_endpoint):
    if input_endpoint:
        return {'@model': f'HD2_AppDSPFlow{path_number + 1}Input'}
    return {'@model': 'HD2_AppDSPFlowOutput'}


def _junction_node(catalog, preset, path_number, position, fallback):
    number = preset.junction_model(position)
    symbol = catalog.symbol(number) if number is not None else None
    attach = preset.attach_of(position)
    located = preset.position_of(path_number, attach) if attach is not None else None
    return {
        '@model': symbol.symbol if symbol else fallback,
        '@attach': preset.local_attach_of(position) or 0,
        '@position': located[1] if located else 0,
    }


def export_hlx(blob: bytes, name: str, resources: Path) -> bytes:
    """Turn the live edit-buffer blob into an HX Edit .hlx preset document."""
    preset = _decode_blob(blob)
    catalog = _catalog(resources)
    name = name or 'HX Edit Unbound preset'
    dsp_maps = [{}]
    next_block, next_cab = [0], [0]
    slot_nodes = {}
    path_number, opened = 0, False
    skipped = []

    for slot in preset.slots:
        if slot.kind == 0:
            if opened:
                path_number += 1
                dsp_maps.append({})
                next_block.append(0)
                next_cab.append(0)
            opened = True
        elif slot.kind in (6, 7) and slot.model_id() is not None:
            if path_number >= len(dsp_maps):
                continue
            before = next_block[path_number]
            node = _block_node(slot, slot.model_id(), slot.values(), catalog, skipped)
            if node is not None:
                key = f'block{before}'
                dsp_maps[path_number][key] = node
                next_block[path_number] += 1
                slot_nodes[slot.index] = (path_number, key)
            if slot.paired_id() is not None:
                cab_key = f'cab{next_cab[path_number]}'
                amp_key = f'block{next_block[path_number] - 1}'
                amp = dsp_maps[path_number].get(amp_key)
                if amp is not None:
                    amp['@cab'] = cab_key
                cab = _block_node(slot, slot.paired_id(), slot.paired_values(), catalog, skipped)
                if cab is not None:
                    dsp_maps[path_number][cab_key] = cab
                next_cab[path_number] += 1

    for number, path in enumerate(preset.paths):
        if number >= len(dsp_maps):
            continue
        dsp = dsp_maps[number]
        if path.input is not None:
            dsp['inputA'] = _endpoint(number, True)
        if path.output is not None:
            dsp['outputA'] = _endpoint(number, False)
        if path.split is not None and path.join is not None:
            dsp['split'] = _junction_node(catalog, preset, number, path.split, 'HD2_AppDSPFlowSplitY')
            dsp['join'] = _junction_node(catalog, preset, number, path.join, 'HD2_AppDSPFlowJoin')
            dsp['inputB'] = _endpoint(number, True)
            dsp['outputB'] = _endpoint(number, False)

    for number, dsp in enumerate(dsp_maps):
        for key in list(dsp):
            if not key.startswith('block'):
                continue
            node = dsp[key]
            located = preset.position_of(number, node['@slot'])
            if located is None:
                continue
            node['@path'], node['@position'] = located

    tone = {f'dsp{number}': dsp for number, dsp in enumerate(dsp_maps)}
    dsp_count = max(len(preset.paths), 1)
    for index, snapshot in enumerate(preset.snapshots()):
        by_dsp = [{} for _ in range(dsp_count)]
        for slot_index, (dsp_number, node_name) in slot_nodes.items():
            if slot_index < len(snapshot['enabled']) and snapshot['enabled'][slot_index] is not None:
                by_dsp[dsp_number][node_name] = snapshot['enabled'][slot_index]
        for dsp_number, path in enumerate(preset.paths):
            if path.split is not None and preset.junction_switchable(path.split):
                state = snapshot['enabled'][path.split] if path.split < len(snapshot['enabled']) else None
                if state is not None and dsp_number < dsp_count:
                    by_dsp[dsp_number]['split'] = state
        tone[f'snapshot{index}'] = {
            '@name': snapshot['name'],
            '@valid': snapshot['valid'],
            '@custom_name': snapshot['named'],
            '@tempo': snapshot['tempo'] if snapshot['tempo'] is not None else 120.0,
            '@ledcolor': 0,
            '@pedalstate': 0,
            'blocks': {f'dsp{number}': states for number, states in enumerate(by_dsp)},
        }
    tempo = preset.tempo()
    if tempo is not None:
        tone['global'] = {'@tempo': tempo}

    document = {
        'schema': 'L6Preset',
        'version': 6,
        'data': {
            'device': HELIX_FLOOR_DEVICE,
            'device_version': 0,
            'meta': {'name': name},
            'tone': tone,
        },
    }
    return (json.dumps(document, ensure_ascii=False, indent=2, sort_keys=True) + '\n').encode('utf-8')


def _numbered(node, prefix):
    found = []
    for key in node:
        if not isinstance(key, str) or not key.startswith(prefix):
            continue
        rest = key[len(prefix):]
        if rest.isdigit():
            found.append((int(rest), key))
    return sorted(found)


def _explicitly_placed(node):
    return '@slot' in node or '@position' in node


def _values_for(symbol, node, catalog):
    values = []
    for index, name in enumerate(symbol.parameters):
        if name in node:
            value = _number(node[name])
            if value is None:
                raise HlxConvertError(f"{name} is not a numeric parameter value")
            if not math.isfinite(value):
                raise HlxConvertError(f"{name} is not a finite number")
            param = catalog.param(symbol.number, index)
            if param is not None and not param.accepts(value):
                raise HlxConvertError(f"{param.name} value {value} is outside {param.minimum}..{param.maximum}")
        else:
            value = catalog.default_of(symbol.number, name)
        values.append(value)
    if '@unnamed' in node:
        extra = node['@unnamed']
        if not isinstance(extra, list):
            raise HlxConvertError('@unnamed parameters are not an array')
        for index, raw in enumerate(extra):
            value = _number(raw)
            if value is None:
                raise HlxConvertError(f"unnamed parameter {index} is not numeric")
            if not math.isfinite(value):
                raise HlxConvertError('an unnamed parameter is not a finite number')
            values.append(value)
    return values


def _build_slot(node, cab, catalog):
    name = node.get('@model')
    if not isinstance(name, str):
        raise HlxConvertError('no @model')
    if '@stereo' in node and not isinstance(node['@stereo'], bool):
        raise HlxConvertError('@stereo is not a boolean value')
    symbol = catalog.resolve(name, node)
    if symbol is None:
        raise HlxConvertError(f"the catalog does not know {name}")
    values = _values_for(symbol, node, catalog)
    paired = None
    if cab is not None:
        cab_name = cab.get('@model') if isinstance(cab.get('@model'), str) else ''
        cab_symbol = catalog.resolve(cab_name, cab)
        if cab_symbol is None:
            raise HlxConvertError(f"the catalog does not know the cab {cab_name}")
        paired = (cab_symbol.number, _values_for(cab_symbol, cab, catalog))
    if '@enabled' in node:
        if not isinstance(node['@enabled'], bool):
            raise HlxConvertError('@enabled is not a boolean value')
        enabled = node['@enabled']
    else:
        enabled = True
    if catalog.type_tag(symbol.number, paired is not None) is None:
        raise HlxConvertError(f"no engine class for {name}")
    if catalog.value_count_2(symbol.number, len(values)) is None:
        raise HlxConvertError(f"no value count for {name}")
    return {'model': symbol.number, 'values': values, 'paired': paired[0] if paired else None, 'enabled': enabled}


def plan_hlx(document: bytes, template_blob: bytes, resources: Path) -> dict:
    """Translate an .hlx into the model, value and bypass edits the live session applies."""
    try:
        parsed = json.loads(document)
    except (TypeError, UnicodeDecodeError, ValueError) as error:
        raise HlxConvertError(f"parse .hlx: {error}") from error
    if not isinstance(parsed, dict):
        raise HlxConvertError('parse .hlx: the document is not a JSON object')
    preset = _decode_blob(template_blob, template=True)
    catalog = _catalog(resources)
    tone = parsed.get('data', {}).get('tone') if isinstance(parsed.get('data'), dict) else None
    runs = []
    for path in preset.paths:
        run = []
        if path.input is not None and path.output is not None:
            run.extend(range(path.input + 1, path.output))
        if path.split is not None and path.join is not None:
            run.extend(range(path.split + 1, path.join))
        runs.append(run)

    skipped, placed = [], {}
    for dsp_number, run in enumerate(runs):
        dsp = tone.get(f'dsp{dsp_number}') if isinstance(tone, dict) else None
        if not isinstance(dsp, dict):
            continue
        named = _numbered(dsp, 'block')
        named.sort(key=lambda pair: not _explicitly_placed(dsp[pair[1]]))
        cab_nodes = _numbered(dsp, 'cab')
        used = set()
        for _number, key in named:
            node = dsp.get(key)
            if not isinstance(node, dict):
                continue
            explicit = _explicitly_placed(node)
            if '@path' in node:
                branch = _uint(node['@path'])
                if branch is None:
                    skipped.append(f"{key}: @path is not a non-negative integer")
                    continue
            else:
                branch = 0
            if '@slot' in node:
                recorded = _uint(node['@slot'])
            else:
                position = _uint(node['@position']) if '@position' in node else None
                recorded = preset.slot_of(dsp_number, branch, position) if position is not None else None
            if recorded is not None and recorded not in run:
                recorded = None
            if explicit and recorded is None:
                skipped.append(f"{key}: its recorded position is outside this chain")
                continue
            position = recorded
            if position is None:
                position = next((slot for slot in run if slot not in used), None)
            if position is None:
                skipped.append(f"{key}: the chain has no room left")
                continue
            if position in used:
                skipped.append(f"{key}: another block already uses slot {position}")
                continue
            cab = None
            cab_name = node.get('@cab')
            if isinstance(cab_name, str):
                cab = dsp.get(cab_name)
            if cab is None and recorded is not None:
                for _cab_number, cab_key in cab_nodes:
                    candidate = dsp.get(cab_key)
                    if isinstance(candidate, dict) and _uint(candidate.get('@slot')) == recorded:
                        cab = candidate
                        break
            if not isinstance(cab, dict):
                cab = None
            try:
                built = _build_slot(node, cab, catalog)
            except HlxConvertError as error:
                skipped.append(f"{key}: {error}")
                continue
            if preset.slots[position].kind not in (6, 8):
                skipped.append(f"{key}: slot {position} would not take it")
                continue
            placed[position] = built
            used.add(position)

        if dsp_number < len(preset.paths):
            path = preset.paths[dsp_number]
            for node_key, junction in (('split', path.split), ('join', path.join)):
                wanted = dsp.get(node_key)
                wanted = wanted.get('@model') if isinstance(wanted, dict) else None
                if not isinstance(wanted, str):
                    continue
                holding_symbol = catalog.symbol(preset.junction_model(junction)) \
                    if junction is not None and preset.junction_model(junction) is not None else None
                holding = holding_symbol.symbol if holding_symbol else None
                if holding == wanted:
                    continue
                if holding is not None:
                    skipped.append(f"dsp{dsp_number}/{node_key}: the file wants {wanted}, the chain has {holding}")
                else:
                    skipped.append(f"dsp{dsp_number}/{node_key}: the file wants {wanted}, the chain has no {node_key}")

    steps, warnings = [], []
    for position in sorted(placed):
        built = placed[position]
        params = []
        for index, value in enumerate(built['values']):
            param = catalog.param(built['model'], index)
            params.append({'index': index, 'value': value, 'kind': param.kind if param else None})
        steps.append({'block': position, 'model': built['model'], 'paired': built['paired'],
                      'enabled': built['enabled'], 'params': params})
        if built['paired'] is not None:
            warnings.append(f"block {position}: its paired cab is placed, but the cab's own settings are not applied")
    name = parsed.get('data', {}).get('meta', {}).get('name') if isinstance(parsed.get('data'), dict) else None
    return {'name': name if isinstance(name, str) else '(unnamed)', 'steps': steps,
            'skipped': skipped, 'warnings': warnings}
