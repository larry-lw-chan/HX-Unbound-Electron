"""The Workbench's live session: the Floor's own preset instead of the demo's memory.

The unit's edit buffer (floor_usb command 0x16) is the preset: helix_blob reads its 20-entry grids per DSP. This
module turns them into the page's state — the same shape demo_session.demo_state makes — and writes the page's
edits back into the blob (0x15). HX Edit must be closed: it holds the same USB interface.

The unit's preset ids are HX Edit's own table (res/Helix.sym, its position is the id) plus the NAM blocks the firmware
declares in its identify reply (0x4f: 380 NAM A2 Lite, 768 NAM Pedal, 516 NAM Lite 16, 572 NAM Lite 14). A model id
names a Mono or Stereo variant of a catalog model (HD2_DelayTransistorTapeMono); the page knows the catalog's base
symbol, and the block's "stereo" says which variant it is.
"""
from __future__ import annotations

import copy
import base64
import json
import math
import time
from pathlib import Path

import floor_firmware
import floor_send
import floor_usb
import hlx_convert
import helix_assign
import helix_blob
import helix_catalog
import library_backend
import live_assign
import live_floor
import live_levels
import live_slots
import nam_catalog
import focus_view

from session_base import SessionBase

# The unit's own block layouts (body key 9): what a block of each kind looks like. helix-lt-nam's hx_smoke.py names
# them: 1 effects, 8 delays and reverbs, 17 amps and preamps, 31 single cabs, 32 dual cabs, 33 amp + cab.
KIND_EFFECT, KIND_DELAY, KIND_AMP = 1, 8, 17
# What this session can place: the kinds every model of them shares (a cab's kit half is a separate shape)
PLACEABLE_KEYS = {'amp': KIND_AMP, 'preamp': KIND_AMP, 'delay': KIND_DELAY, 'reverb': KIND_DELAY}
# The unit's split models by the split entry's type word (body key 14); Split A/B is 0
SPLIT_SYMBOLS = ('HD2_AppDSPFlowSplitAB', 'HD2_AppDSPFlowSplitXOver', 'HD2_AppDSPFlowSplitY', 'HD2_AppDSPFlowSplitDyn')
INPUT_PARAMS = ('noiseGate', 'threshold', 'decay')
OUTPUT_PARAMS = ('pan', 'gain')
JOIN_SYMBOL = 'HD2_AppDSPFlowJoin'
INPUT_SYMBOLS = {0: 'HD2_AppDSPFlow1Input', 1: 'HD2_AppDSPFlow2Input'}
OUTPUT_SYMBOL = 'HD2_AppDSPFlowOutput'
# Where an input's and an output's own values live in the entry body, and the params' order (Helix.sym's own)
INPUT_ROUTE, OUTPUT_ROUTE = 5, 6
ENTRY_VALUES = 7
# A split / join body: 14 lane B's input {5: route, 7: values}, 15 the split {7: values, 8: model, 10: enabled,
# 13: gap}, 18 "it is there"; a join body: 16 lane B's output {6: route, 7: values}, 17 the mixer (same keys), 18.
SPLIT_INPUT, SPLIT_NODE, JOIN_OUTPUT, JOIN_NODE, ROUTE_BRANCH = 14, 15, 16, 17, 18
GRAMMAR_SWITCHES = ('@trails',)          # the trailing switch some blocks keep after their model's own values
VARIANT_STEREO = {'Mono': False, 'Stereo': True}


class LiveError(Exception):
    """A live request the unit or its preset cannot take."""


def _text_keys(value):
    """MessagePack keys as the unit sent them (bytes) read as text, recursively."""
    if isinstance(value, dict):
        return {(key.decode('utf-8', 'replace') if isinstance(key, (bytes, bytearray)) else key): _text_keys(item)
                for key, item in value.items()}
    if isinstance(value, list):
        return [_text_keys(item) for item in value]
    if isinstance(value, (bytes, bytearray)):
        try:
            return bytes(value).split(b'\0')[0].decode('utf-8')
        except UnicodeDecodeError:
            return value
    return value


def symbol_table(resources, identity=None):
    """The unit's preset ids: HX Edit's res/Helix.sym, with the NAM blocks the firmware declares in its identify reply
    (0x4f). [{symbol, parameters}] — the position in this list is the model id the edit buffer holds."""
    entries = json.loads((Path(resources) / 'Helix.sym').read_text(encoding='utf-8'))
    table = [{'symbol': str(entry.get('symbol') or ''),
              'parameters': [str(name) for name in entry.get('parameters') or []]}
             for entry in entries if isinstance(entry, dict)]
    declared = set()
    blocks = identity.get('blocks') if isinstance(identity, dict) else None
    for block in blocks or []:
        if isinstance(block, list) and block and isinstance(block[0], int):
            declared.add(block[0])
    for model_id, symbol in ((floor_firmware.NAM_ID, floor_firmware.NAM_SYMBOL),
                             (floor_firmware.PEDAL_ID, floor_firmware.PEDAL_SYMBOL),
                             (floor_firmware.LITE16_ID, floor_firmware.LITE16_SYMBOL),
                             (floor_firmware.LITE14_ID, floor_firmware.LITE14_SYMBOL)):
        if model_id in declared and model_id < len(table):
            table[model_id] = {'symbol': symbol, 'parameters': []}
    return table


def model_defaults(resources):
    """{symbol: {parameter: default}} from HX Edit's HelixModelDefs.bin: every parameter a model has, including the
    ones the catalog hides (a time or rate control's SyncSelect and TempoSync switch)."""
    definitions = helix_catalog.load(Path(resources) / 'HelixModelDefs.bin', clean_strings=True)
    out = {}
    for model in definitions:
        if not isinstance(model, dict) or not model.get('symbolicID'):
            continue
        out[str(model['symbolicID'])] = {str(param.get('symbolicID')): param.get('default')
                                         for param in model.get('params') or []
                                         if isinstance(param, dict) and param.get('symbolicID')}
    return out


def variant_of(symbol):
    """(base, stereo or None): HD2_DelayTransistorTapeStereo -> ('HD2_DelayTransistorTape', True)."""
    for suffix, stereo in VARIANT_STEREO.items():
        if symbol.endswith(suffix) and len(symbol) > len(suffix):
            return symbol[:-len(suffix)], stereo
    return symbol, None


class LiveSession(SessionBase):
    """The Workbench over USB: the unit's preset read, edited and written back, in the page's own terms."""

    def __init__(self, catalog, resources, editor=None, trace=None):
        self.resources = Path(resources)
        self.trace = trace or (lambda *_: None)
        self.editor = editor if editor is not None else floor_usb.Editor(resources=self.resources, trace=self.trace)
        port = getattr(self.editor, 'port', None)
        if port is not None and hasattr(port, 'start_heartbeat'):
            # (nothing else polls the unit between two asks: the streams must be kept alive or the unit drops them)
            port.start_heartbeat()
        product = getattr(getattr(self.editor, 'link', None), 'product', None)
        self.model = floor_usb.PRODUCTS.get(product, '')
        try:
            self.identity = _text_keys(self.editor.info())
        except floor_usb.FloorUsbError as error:
            self.trace(f'floor live: no identify reply ({error})')
            self.identity = None
        self.table = symbol_table(self.resources, self.identity)
        self.defaults = model_defaults(self.resources)
        self.by_symbol = {}
        for index, entry in enumerate(self.table):
            self.by_symbol.setdefault(entry['symbol'], index)
        self.blob = b''
        self.magic = helix_blob.MAGIC
        self.sections = {}
        self.current_preset = {'setlist': 0, 'preset': 0, 'name': '', 'modified': False}
        self._preset_rename = None
        self._setlist_names = None
        self._looking = None
        self._undo_blobs, self._redo_blobs = [], []
        super().__init__(catalog)
        self.library_backend = library_backend.LibraryBackend(emit=self.push)
        self.slots = live_slots.LiveSlots(self, self.library_backend)
        self.library_backend.on_primed = self.slots.prime_done
        self.assignments = live_assign.LiveAssignments(self)
        self.levels = live_levels.LiveLevels(self, self.slots)
        self.library_backend.on_status = lambda: self.push(
            {'type': 'session', 'kind': 'status', 'data': self.slots.status()})
        # The look and Art packs views share the legacy Floor tool's state.  Keep their settings on this PC so a
        # look survives a new launch; the default is the same empty settings the demo starts with.
        self.demo_settings = nam_catalog.load_settings()
        self.look = focus_view.look_view(self.demo_settings)
        self.floor = live_floor.LiveFloor(self)
        self.reload()

    def _sync_selected(self):
        super()._sync_selected()
        adapter = getattr(self, 'assignments', None)
        if adapter is not None:
            adapter.apply_to_state()

    def _change_look(self, value):
        answer = super()._change_look(value)
        if answer and answer[0].get('type') == 'look':
            try:
                nam_catalog.write_settings(self.demo_settings)
            except OSError as error:
                self.trace(f'floor look: could not keep the look settings ({error})')
            # The Art packs/Floor chip state depends on the look (pending/count); keep the page current.
            try:
                answer = answer + self.floor.messages(fresh=True)
            except Exception as error:
                self.trace(f'floor look: could not read the Floor look state ({error})')
        return answer

    # ---- the unit's palette of models ----------------------------------------------------------------------

    def symbol_of(self, model_id):
        entry = self.table[model_id] if isinstance(model_id, int) and 0 <= model_id < len(self.table) else None
        return entry['symbol'] if entry else ''

    def parameters_of(self, model_id):
        """The model's parameter ids in the unit's own order: the order the edit buffer's values are in."""
        if isinstance(model_id, int) and 0 <= model_id < len(self.table):
            names = self.table[model_id]['parameters']
            if names:
                return list(names)
        model = self.catalog.get('models', {}).get(self.symbol_of(model_id), {})
        return [param.get('id') for param in model.get('params') or [] if param.get('id') and not param['id'].startswith('@')]

    def catalog_symbol(self, model_id):
        """(the catalog's symbol for a model id, its stereo variant or None)."""
        symbol = self.symbol_of(model_id)
        if not symbol:
            return '', None
        models = self.catalog.get('models', {})
        if symbol in models:
            return symbol, variant_of(symbol)[1]
        base, stereo = variant_of(symbol)
        return (base, stereo) if base in models else (symbol, None)

    def variant_id(self, symbol, stereo):
        """The unit's model id for a catalog symbol's mono or stereo version: the variant asked for, else the other
        one it has (HD2_ReverbPlate is stereo only), else the symbol itself (a model with one version)."""
        base, own = variant_of(symbol)
        wanted, other = ('Stereo', 'Mono') if stereo else ('Mono', 'Stereo')
        for name in (symbol, base + wanted, base + other, base):
            if name in self.by_symbol:
                return self.by_symbol[name]
        for name in (symbol + wanted, symbol + other):
            if name in self.by_symbol:
                return self.by_symbol[name]
        return None

    def kind_of(self, symbol):
        """The block layout (body key 9) of a catalog model this session can place, or None."""
        key = (self.catalog.get('models', {}).get(symbol) or {}).get('key')
        return PLACEABLE_KEYS.get(key)

    # ---- reading the unit ---------------------------------------------------------------------------------

    def reload(self):
        """Read the unit's current preset and its edit buffer and build the page's state from them."""
        self._looking = None
        self.current_preset = self.editor.current()
        self.adopt(self.editor.edit_buffer())
        return self._messages()

    def check_floor_status(self, timeout=20):
        """Read the Floor's status with its tool, lending the tool this session's USB link for the read.

        The editor service and the HX Unbound Floor tool cannot both claim the Floor's USB interface. Close this
        session's editor for the read, reopen it and reload the edit buffer afterwards; the app stays open, so the
        Check the Floor action does not look like a crash and does not need its slow quit/relaunch cycle.
        """
        with self._lock:
            self.editor.close()
            try:
                seen = floor_send.read_floor(self.library_backend.library.folder, self.demo_settings, timeout=timeout)
            finally:
                # (a fresh Editor opens the interface again; the same session keeps its library and undo history)
                self.editor = floor_usb.Editor(resources=self.resources, trace=self.trace)
                port = getattr(self.editor, 'port', None)
                if port is not None and hasattr(port, 'start_heartbeat'):
                    port.start_heartbeat()
                self._setlist_names = None
                self.reload()
            return seen

    def adopt(self, blob):
        """Take a blob as the preset the state shows (the unit's own read, or our last write)."""
        adapter = getattr(self, 'assignments', None)
        if adapter is not None:
            adapter.forget()
        self.magic, self.sections = helix_blob.decode(blob)
        self.blob = blob
        self.state = self._device_state()
        self.snapshot_values = self._device_snapshots(self.state['blocks'])
        model = self._find_block(self.state.get('selected'))
        first = model or next((block for block in self.state['blocks'] if str(block['id']).startswith('block')), None)
        self.state['selected'] = {'dsp': first['dsp'], 'id': first['id']} if first else None
        self._sync_selected()

    def _device_state(self):
        names = self.editor.preset_names(self.current_preset.get('setlist', 0))
        names = [name for name in names if name]
        preset_number = self.current_preset.get('preset', 0)
        name = self.current_preset.get('name') or (names[preset_number] if preset_number < len(names) else '')
        if name and preset_number < len(names):
            names[preset_number] = name
        snapshots = helix_blob.snapshot_names(self.sections) or ['SNAPSHOT 1']
        snapshot = min(helix_blob.snapshot_index(self.sections), len(snapshots) - 1)
        state = {
            'blocks': self._device_blocks(),
            'selected': None,
            'values': {},
            'preset': {'setlist': self.current_preset.get('setlist', 0), 'number': preset_number, 'name': name},
            'presets': names,
            'snapshots': snapshots,
            'snapshot': snapshot,
            'tempo': helix_blob.tempo(self.sections) or (helix_blob.snapshot_tempos(self.sections) or [0.0])[0] or 120.0,
            'topology': [self._topology_word(dsp) for dsp in (0, 1)],
            'captures': [], 'irs': [], 'versionCaptures': [],
            'undoAt': len(self._undo_blobs), 'redo': bool(self._redo_blobs),
            'presetRenameReady': True,
            'presetRename': dict(self._preset_rename) if self._preset_rename else None,
        }
        if getattr(self, 'slots', None) is not None:
            state.update(self.slots.state_fields())
        setlists = self._setlist_names
        if setlists is None:
            try:
                setlists = self.editor.setlist_names()
            except (AttributeError, floor_usb.FloorUsbError):
                setlists = []
            self._setlist_names = setlists
        if setlists:
            state['setlists'] = {'names': list(setlists),
                                 'shown': self._looking['setlist'] if self._looking
                                 else self.current_preset.get('setlist', 0)}
        state['looking'] = copy.deepcopy(self._looking) if self._looking else None
        return state

    def _device_blocks(self):
        """The page's blocks from the unit's grids: the ends, the two lanes and the split and mixer nodes."""
        blocks = []
        for dsp in helix_blob.SECTION_DSP:
            grid = helix_blob.grid(self.sections, dsp)
            end = lambda index: grid[index].get(helix_blob.K_BODY) or {}
            input_body, output_body = end(0), end(9)
            split_body, join_body = end(10), end(19)
            # lane B's own ends live in the split and the mixer: 14 is its input ({5: route, 7: values}), 16 its
            # output ({6: route, 7: values}); 15 and 17 are the split and the mixer themselves ({8: model id,
            # 13: place, 10: enabled, 7: values})
            lane_b_input, lane_b_output = split_body.get(14) or {}, join_body.get(16) or {}
            split, join = split_body.get(15) or {}, join_body.get(17) or {}
            blocks.append({'dsp': dsp, 'id': 'inputA', 'model': INPUT_SYMBOLS[dsp], 'position': 0, 'path': 0,
                           'enabled': True, 'input': _route_input(input_body),
                           'values': _block_at(input_body, INPUT_PARAMS)})
            blocks.append({'dsp': dsp, 'id': 'inputB', 'model': INPUT_SYMBOLS[dsp], 'position': 0, 'path': 1,
                           'enabled': True, 'input': _route_input(lane_b_input),
                           'values': _block_at(lane_b_input, INPUT_PARAMS)})
            for lane in (0, 1):
                for position in range(helix_blob.BLOCKS_PER_LANE):
                    index = helix_blob.entry_index(lane, position)
                    entry = grid[index]
                    if not helix_blob.is_block(entry):
                        continue
                    model_id = helix_blob.block_model(entry)
                    symbol, stereo = self.catalog_symbol(model_id)
                    block = {'dsp': dsp, 'id': f'block{lane * helix_blob.BLOCKS_PER_LANE + position}',
                             'model': symbol, 'position': position, 'path': lane,
                             'enabled': helix_blob.block_enabled(entry),
                             'values': self._block_values(model_id, entry)}
                    if stereo is not None:
                        block['stereo'] = stereo
                    blocks.append(block)
            blocks.append({'dsp': dsp, 'id': 'outputA', 'model': OUTPUT_SYMBOL, 'position': 9, 'path': 0,
                           'enabled': True, 'output': _route_output(output_body),
                           'values': _block_at(output_body, OUTPUT_PARAMS)})
            blocks.append({'dsp': dsp, 'id': 'outputB', 'model': OUTPUT_SYMBOL, 'position': 9, 'path': 1,
                           'enabled': True, 'output': _route_output(lane_b_output),
                           'values': _block_at(lane_b_output, OUTPUT_PARAMS)})
            blocks.append({'dsp': dsp, 'id': 'split', 'model': self.symbol_of(split.get(8)) or SPLIT_SYMBOLS[0],
                           'position': _place(split), 'path': 0, 'enabled': bool(split.get(10, True)),
                           'values': self._flow_values(split)})
            blocks.append({'dsp': dsp, 'id': 'join', 'model': self.symbol_of(join.get(8)) or JOIN_SYMBOL,
                           'position': _place(join), 'path': 0, 'enabled': bool(join.get(10, True)),
                           'values': self._flow_values(join)})
        return blocks

    def _flow_values(self, entry):
        """A split's or a mixer's own values by the catalog's ids (its model's params, in the unit's order)."""
        model_id = entry.get(8)
        values = ((entry.get(7) or {}).get(4) if isinstance(entry.get(7), dict) else None) or []
        symbol = self.symbol_of(model_id) if isinstance(model_id, int) else ''
        params = [param.get('id') for param in (self.catalog.get('models', {}).get(symbol) or {}).get('params') or []]
        return {name: values[index] for index, name in enumerate(params) if index < len(values)}

    def _block_values(self, model_id, entry):
        """The block's parameter values by the catalog's own ids."""
        names = self.parameters_of(model_id)
        values = helix_blob.block_values(entry) if _has_block_values(entry) else []
        symbol, _stereo = self.catalog_symbol(model_id)
        known = {param.get('id') for param in (self.catalog.get('models', {}).get(symbol) or {}).get('params') or []}
        out = {}
        for index, name in enumerate(names):
            if index >= len(values):
                break
            if name in known:
                out[name] = values[index]
        extras = values[len(names):]
        for offset, name in enumerate(GRAMMAR_SWITCHES):
            if offset < len(extras) and name in known:
                out[name] = extras[offset]
        return out

    def _device_snapshots(self, blocks):
        """The unit's snapshots from the blob: each block's on/off (section 10 key 3) and the values section 4
        records point to (key 2); the current snapshot's grid is the base, the records overlay it."""
        count = max(len(self.state.get('snapshots') or ['']), 1)
        records = helix_blob.snapshot_records(self.sections)
        places = {}
        for block in blocks:
            position = self._grid_index_of(block)
            places[self._identity(block)] = (position, self._entry_of(block))
        out = []
        for index in range(count):
            values = helix_blob.snapshot_values(self.sections, index)
            snapshot = {}
            for block in blocks:
                record = {'enabled': block.get('enabled', True),
                          'values': copy.deepcopy(block.get('values') or {})}
                position, entry = places[self._identity(block)]
                if position is not None and helix_blob.is_block(entry):
                    enabled = helix_blob.snapshot_enabled(self.sections, index, block['dsp'], position)
                    if enabled is not None:
                        record['enabled'] = enabled
                    names = self.parameters_of(helix_blob.block_model(entry))
                    for item in records:
                        if item['dsp'] != block['dsp'] or item['grid'] != position or item['row'] not in values:
                            continue
                        if 0 <= item['param'] < len(names):
                            name = names[item['param']]
                            if name in record['values']:
                                record['values'][name] = values[item['row']]
                snapshot[self._identity(block)] = record
            out.append(snapshot)
        return out

    def _grid_index_of(self, block):
        """The grid index (0..19) of a state block: a chain block's place, or an end's own grid slot."""
        ident = str(block.get('id') or '')
        if ident == 'inputA':
            return 0
        if ident == 'outputA':
            return 9
        if ident == 'split':
            return 10
        if ident == 'join':
            return 19
        if ident.startswith('block') and ident[5:].isdigit():
            lane, place = divmod(int(ident[5:]), helix_blob.BLOCKS_PER_LANE)
            if lane in (0, 1) and 0 <= place < helix_blob.BLOCKS_PER_LANE:
                return helix_blob.entry_index(lane, place)
        return None

    # ---- the state's own helpers ---------------------------------------------------------------------------

    def _library_view(self):
        backend = getattr(self, 'library_backend', None)
        return backend.library_view() if backend is not None else super()._library_view()

    def boot_messages(self):
        messages = super().boot_messages()
        for message in messages:
            if message.get('type') == 'options':
                message['options'] = {**message.get('options', {}), 'level': True}
        messages.append(self.slots.prefs_message())
        return messages

    def import_nam_data(self, data, filename):
        return self.library_backend.import_nam(data, filename)

    def import_demo_picture(self, value):
        return self.library_backend.import_picture(value)

    def export_nam_data(self, identity):
        return self.library_backend.export_nam(identity)

    def preset_document(self):
        """The Workbench's preset-JSON form of the live preset (the same shape the demo exports).

        HX Edit's native containers are a separate format; this is the app's own JSON, read back by the demo.
        The document is a snapshot of the edit buffer and does not include the undo history."""
        with self._lock:
            blocks = [copy.deepcopy(block) for block in self.state['blocks']
                      if str(block.get('id', '')).startswith('block')]
            identities = {self._identity(block) for block in blocks}
            assignments = {}
            selected = copy.deepcopy(self.state.get('selected'))
            for block in blocks:
                self.state['selected'] = {'dsp': block['dsp'], 'id': block['id']}
                self._sync_selected()
                assignments[self._identity(block)] = copy.deepcopy(self.state.get('assign') or {})
            self.state['selected'] = selected
            try:
                self._sync_selected()
            except Exception:
                pass
            settings = copy.deepcopy(self.demo_settings)
            return {
                'format': 'hx-edit-unbound-demo',
                'version': 1,
                'blob': base64.b64encode(self.blob).decode('ascii'),
                'preset': {'name': self.state['preset'].get('name', ''),
                           'tempo': self.state.get('tempo', 120.0)},
                'blocks': blocks,
                'snapshots': list(self.state.get('snapshots') or []),
                'snapshot': self.state.get('snapshot', 0),
                'snapshotValues': [{key: copy.deepcopy(record) for key, record in records.items()
                                    if key in identities} for records in self.snapshot_values],
                'settings': settings,
                'assignments': assignments,
            }

    def import_document(self, document):
        """Load a live preset-JSON export into the edit buffer.

        The document must carry the ``blob`` field that ``preset_document`` writes: the edit-buffer document already
        encodes every block, parameter, snapshot and assignment exactly, so no lossy JSON-to-blob conversion is
        involved. Demo-exported JSON (which has no device blob) is still a demo-only import.
        """
        if not isinstance(document, dict) or document.get('format') != 'hx-edit-unbound-demo' \
                or document.get('version') != 1:
            return self._notice('Unsupported preset JSON.')
        encoded = document.get('blob')
        if not isinstance(encoded, str) or len(encoded) > 4 * 1024 * 1024:
            return self._import_demo_document(document)
        try:
            raw = base64.b64decode(encoded, validate=True)
            magic, sections = helix_blob.decode(raw)
        except Exception:
            return self._notice('The live edit-buffer data in that preset JSON could not be read.')
        for dsp in helix_blob.SECTION_DSP:
            for entry in helix_blob.grid(sections, dsp):
                if helix_blob.is_block(entry):
                    model_id = helix_blob.block_model(entry)
                    if not 0 <= model_id < len(self.table) or not self.symbol_of(model_id):
                        return self._notice('That preset JSON uses a model this unit has not declared.')
        try:
            self.editor.set_edit_buffer(raw, settle=0.4)
        except floor_usb.FloorUsbError as error:
            return self._notice(f'The unit did not take the preset JSON: {error}')
        self._undo_blobs.clear()
        self._redo_blobs.clear()
        self.adopt(raw)
        self.current_preset['modified'] = True
        return self._messages()

    def _import_demo_document(self, document):
        """Import a Workbench demo-format JSON (no live blob) through the same document validator.

        Only models the live session can place are accepted (amp/preamp/delay/reverb).  The demo's snapshot records
        become source-19 snapshot parameters on the live blob; controller assignments are rebuilt where possible.
        """
        import demo_session
        demo = demo_session.DemoSession(self.catalog)
        for key in ('captures', 'irs', 'versionCaptures'):
            demo.state[key] = copy.deepcopy(self.state.get(key, []))
        answer = demo.import_document(document)
        if answer and answer[0].get('type') == 'notice':
            return self._notice(answer[0].get('text'))
        blocks = [block for block in demo.state['blocks']
                  if str(block.get('id', '')).startswith('block')]
        for block in blocks:
            if self.kind_of(block.get('model', '')) is None \
                    or self.variant_id(block.get('model', ''), bool(block.get('stereo'))) is None:
                return self._notice('The live session cannot place every model in that preset JSON.')
        old_count = len(helix_blob.snapshot_names(self.sections))
        if len(demo.state.get('snapshots') or []) < 1 or old_count < 1:
            return self._notice('That preset JSON has no snapshots the live session can use.')
        if len(demo.state['snapshots']) > old_count:
            return self._notice('That preset JSON has more snapshots than the live preset.')
        count = old_count
        sections = self.sections
        for dsp in helix_blob.SECTION_DSP:
            grid = helix_blob.grid(sections, dsp)
            for index in range(len(grid)):
                if helix_blob.is_block(grid[index]):
                    grid[index] = helix_blob.empty_slot()
            self._lane_b_empty(dsp)
        sections[4] = [None] * 20
        added = []
        for block in blocks:
            dsp = block['dsp']
            lane = block.get('path', 0)
            place = block['position']
            model_id = self.variant_id(block['model'], bool(block.get('stereo')))
            names = self.parameters_of(model_id)
            values = self._new_model_values(model_id, block['model'])
            record = (demo.snapshot_values[0].get(self._identity(block)) or {})
            for index, name in enumerate(names):
                if name in (record.get('values') or {}):
                    values[index] = record['values'][name]
            if lane == 1:
                self._lane_b_ready(dsp, place)
            grid = helix_blob.grid(sections, dsp)
            grid[helix_blob.entry_index(lane, place)] = helix_blob.new_block(
                model_id, self.kind_of(block['model']), values, bool(record.get('enabled', True)))
            added.append((self._identity(block), block, dsp,
                          helix_blob.entry_index(lane, place), names))
        for index in range(count):
            name = (demo.state['snapshots'][index] if index < len(demo.state['snapshots'])
                    else 'SNAPSHOT %d' % (index + 1))
            helix_blob.set_snapshot_name(sections, index, name)
        helix_blob.set_snapshot_index(sections, min(demo.state.get('snapshot', 0), count - 1))
        tempo = float(demo.state.get('tempo', 120.0))
        sections[5][helix_blob.K_TEMPO] = tempo
        for snapshot in (sections.get(10) or {}).get(helix_blob.K_SNAPSHOTS) or []:
            if isinstance(snapshot, dict):
                snapshot[helix_blob.SNAPSHOT_TEMPO] = tempo
        records = (demo.snapshot_values + [demo.snapshot_values[-1]] * (count - len(demo.snapshot_values)))
        for index in range(count):
            for identity, block, dsp, grid, names in added:
                record = records[index].get(identity) or {}
                helix_blob.set_snapshot_enabled(sections, index, dsp, grid, bool(record.get('enabled', True)))
        for identity, block, dsp, grid, names in added:
            recs = [records[index].get(identity) or {} for index in range(count)]
            params = (self.catalog.get('models') or {}).get(block['model'], {}).get('params') or []
            for param_index, name in enumerate(names):
                values = [(rec.get('values') or {}).get(name) for rec in recs]
                if all(value == values[0] for value in values):
                    continue
                if not helix_assign.set_controller(sections, dsp, grid, param_index, params, 19):
                    return self._notice('Could not rebuild the preset JSON’s snapshot values on this unit.')
                record = helix_blob.snapshot_record(sections, dsp, grid, param_index)
                if record is None:
                    return self._notice('Could not rebuild the preset JSON’s snapshot values on this unit.')
                row = record['row']
                for index, value in enumerate(values):
                    snapshot = helix_blob._snapshot_entry(sections, index)
                    rows = snapshot.get(helix_blob.SNAPSHOT_VALUES)
                    if not isinstance(rows, list):
                        rows = []
                        snapshot[helix_blob.SNAPSHOT_VALUES] = rows
                    if not any(isinstance(row_item, list) and len(row_item) >= 3
                               and row_item[1] == row for row_item in rows):
                        rows.append([False, row, value])
                    helix_blob.set_snapshot_value(sections, index, row, value)
        for identity, block, dsp, grid, names in added:
            controls = ((demo.demo_assignments.get(identity) or {}).get('controls') or {})
            params = (self.catalog.get('models') or {}).get(block['model'], {}).get('params') or []
            for param_index, name in enumerate(names):
                control = controls.get(name) or {}
                source = control.get('controller', 0)
                if source and source != 19:
                    helix_assign.set_controller(sections, dsp, grid, param_index, params, source,
                                                min=control.get('min'), max=control.get('max'),
                                                cc=control.get('cc') or 0)
            footswitch = ((demo.demo_assignments.get(identity) or {}).get('footswitch') or {})
            index = footswitch.get('index')
            flat = dsp * helix_assign.GRID_SIZE + grid
            if isinstance(index, int) and 1 <= index <= 11:
                source = helix_assign.source_for_footswitch(index)
                if source is not None:
                    helix_assign.assign_bypass(sections, flat, source, True)
            if footswitch.get('cc'):
                self.assignments._set_midi_bypass(flat, footswitch['cc'])
        blob = helix_blob.encode(self.magic, sections, like=self.blob)
        try:
            self.editor.set_edit_buffer(blob, settle=0.4)
        except floor_usb.FloorUsbError as error:
            return self._notice(f'The unit did not take the preset JSON: {error}')
        self._undo_blobs.clear()
        self._redo_blobs.clear()
        self._looking = None
        self.adopt(blob)
        self.current_preset['modified'] = True
        return self._messages()

    def import_native_data(self, data, filename):
        if Path(filename).suffix.lower() != '.hlx':
            return self._notice('The live session imports .hlx presets; .hls and .hlb containers remain in the demo.')
        try:
            plan = hlx_convert.plan_hlx(data, self.blob, self.resources)
        except Exception as error:
            return self._notice(f'The .hlx file could not be imported: {error}')
        skipped = plan.get('skipped') if isinstance(plan, dict) else None
        steps = plan.get('steps') if isinstance(plan, dict) else None
        if not isinstance(steps, list) or not isinstance(skipped, list):
            return self._notice('The .hlx file could not be imported: its edit plan is incomplete.')
        if skipped:
            return self._notice('The .hlx file would lose content hxconv could not place: '
                                + '; '.join(str(item) for item in skipped)[:500])
        slots = len(helix_blob.SECTION_DSP) * helix_blob.GRID_SIZE
        for step in steps:
            if (not isinstance(step, dict) or isinstance(step.get('block'), bool)
                    or not isinstance(step.get('block'), int) or not 0 <= step['block'] < slots
                    or isinstance(step.get('model'), bool) or not isinstance(step.get('model'), int)
                    or self.symbol_of(step.get('model')) == ''
                    or not isinstance(step.get('enabled'), bool)
                    or not isinstance(step.get('params'), list)):
                return self._notice('The .hlx file could not be imported: its edit plan has an invalid step.')
        warnings = [str(item) for item in (plan.get('warnings') or []) if item][:4]
        original = self.blob
        was_modified = bool(self.current_preset.get('modified'))
        location = (self.current_preset.get('setlist', 0), self.current_preset.get('preset', 0))
        expected = {}
        try:
            # A rebuilt .hlx document is not accepted by the pedal (hx-catalog says so itself). Use the ordinary
            # editing commands: clear the old blocks, place each model, set its typed parameters, then its bypass.
            for dsp in helix_blob.SECTION_DSP:
                for index, entry in enumerate(helix_blob.grid(self.sections, dsp)):
                    if helix_blob.is_block(entry):
                        self.editor.clear_block(dsp * helix_blob.GRID_SIZE + index)
            for step in steps:
                self.editor.set_block_model(step['block'], step['model'], step.get('paired'))
            after_models = self._hlx_wait(steps, lambda _sections: True)
            # A paired cab is a model choice here; hx-catalog warns that the cab's own settings are not applied.
            # Use the unit's actual value count: some catalog entries (cab IR) list one more than the pedal stores.
            for step in steps:
                dsp, grid = divmod(step['block'], helix_blob.GRID_SIZE)
                stored = len(helix_blob.block_values(helix_blob.grid(after_models[1], dsp)[grid]))
                applied = []
                for param in step['params'][:stored]:
                    index, kind = param.get('index'), param.get('kind')
                    if kind not in ('bool', 'int', 'float'):
                        warnings.append(f'block {step["block"]}: parameter {index} was left at its default')
                        continue
                    value = self._hlx_param_value(param.get('value'), kind)
                    self.editor.set_block_param(step['block'], index, value)
                    applied.append((index, value, kind))
                self.editor.set_block_enabled(step['block'], step['enabled'])
                expected[step['block']] = applied
            blob, sections = self._hlx_wait(steps, lambda found: self._hlx_values_ok(found, steps, expected))
        except Exception as error:
            try:
                self.editor.set_edit_buffer(original, settle=0.5)
                if was_modified:
                    self.current_preset = self.editor.current()
                else:
                    # set_edit_buffer marks the preset modified even when the old bytes go back. Reloading the
                    # unchanged stored preset clears that flag without discarding any unsaved edit (there were none).
                    self.current_preset = self.editor.load_preset(location[1], setlist=location[0])
            except Exception as restore:
                return self._notice(f'The .hlx edit failed and the edit buffer could not be restored: {error}; {restore}')
            return self._notice(f'The unit did not take the .hlx edit; the previous edit buffer was restored: {error}')
        self._undo_blobs.clear()
        self._redo_blobs.clear()
        self._looking = None
        self.adopt(blob)
        self.current_preset['modified'] = True
        note = 'The .hlx chain was applied as edit steps.'
        if warnings:
            note += ' Notes: ' + '; '.join(warnings) + '.'
        note += (' The preset’s old snapshot values, endpoints and assignments stayed; those recordings can still '
                 'affect the new blocks, so review them before saving.')
        return self._messages() + self._notice(note)

    def _hlx_wait(self, steps, ready):
        """Read the edit buffer until every planned block has its model and ``ready(sections)`` is true."""
        deadline = time.monotonic() + 2.5
        while True:
            blob = self.editor.edit_buffer()
            try:
                magic, sections = helix_blob.decode(blob)
                ok = True
                for step in steps:
                    dsp, grid = divmod(step['block'], helix_blob.GRID_SIZE)
                    entry = helix_blob.grid(sections, dsp)[grid]
                    body = entry.get(helix_blob.K_BODY) if isinstance(entry, dict) else None
                    ref = body.get(helix_blob.K_BODY_MODEL) if isinstance(body, dict) else None
                    if (not helix_blob.is_block(entry) or helix_blob.block_model(entry) != step['model']
                            or not isinstance(ref, dict) or ref.get(helix_blob.K_MODEL_LINKED) != (
                                step.get('paired') is not None)
                            or ref.get(helix_blob.K_MODEL_CAB) != (-1 if step.get('paired') is None
                                                                  else step.get('paired'))):
                        ok = False
                        break
                if ok and ready(sections):
                    return blob, sections
            except (helix_blob.BlobError, KeyError, TypeError, ValueError):
                pass
            if time.monotonic() >= deadline:
                raise ValueError('the unit did not keep the .hlx model changes')
            time.sleep(0.05)

    @staticmethod
    def _hlx_values_ok(sections, steps, expected):
        for step in steps:
            dsp, grid = divmod(step['block'], helix_blob.GRID_SIZE)
            entry = helix_blob.grid(sections, dsp)[grid]
            if helix_blob.block_enabled(entry) != step['enabled']:
                return False
            values = helix_blob.block_values(entry)
            for index, wanted, kind in expected.get(step['block'], []):
                if index >= len(values):
                    return False
                found = values[index]
                if kind == 'bool' and bool(found) != wanted:
                    return False
                if kind == 'int' and int(found) != wanted:
                    return False
                if kind == 'float' and abs(float(found) - wanted) > 2e-5:
                    return False
        return True

    @staticmethod
    def _hlx_param_value(value, kind):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(float(value)):
            raise ValueError('the .hlx plan has a non-numeric parameter value')
        return bool(value) if kind == 'bool' else int(round(float(value))) if kind == 'int' else float(value)

    def export_native_data(self, suffix='.hls'):
        try:
            data = hlx_convert.export_hlx(self.blob, self.state.get('preset', {}).get('name') or '', self.resources)
        except hlx_convert.HlxConvertError as error:
            self.native_export_error = f'The .hlx preset could not be exported: {error}'
            return None
        self.native_export_error = None
        name = (self.state.get('preset', {}).get('name') or 'HX Edit Unbound preset')[:40].replace('/', '-')
        return name + '.hlx', data

    def _topology_word(self, dsp):
        """The path's shape word from the unit's own routing flags (the split's and the mixer's body key 18):
        SABJ has both nodes, SAB an output B of its own, ABJ an input B of its own, AB two separate lanes; A is
        one lane. A lane B with a block on it shows 'B' even when the flags were not set."""
        grid = helix_blob.grid(self.sections, dsp)
        split = bool((grid[10].get(helix_blob.K_BODY) or {}).get(ROUTE_BRANCH))
        join = bool((grid[19].get(helix_blob.K_BODY) or {}).get(ROUTE_BRANCH))
        lane_b = any(helix_blob.is_block(entry) for entry in grid[11:19])
        if not (split or join or lane_b):
            return 'A'
        return ('S' if split else '') + 'AB' + ('J' if join else '')

    def _routing_bodies(self, dsp):
        """(split body, join body, split node, join node, the grid) of one DSP: the body/nodes are the dicts the
        blob holds (created when absent, so a write can always use them)."""
        grid = helix_blob.grid(self.sections, dsp)
        bodies = []
        for index, key in ((10, SPLIT_NODE), (19, JOIN_NODE)):
            entry = grid[index]
            if not isinstance(entry, dict):
                entry = {helix_blob.K_TYPE: helix_blob.TYPE_SPLIT if index == 10 else helix_blob.TYPE_JOIN,
                         helix_blob.K_BODY: {}}
                grid[index] = entry
            body = entry.get(helix_blob.K_BODY)
            if not isinstance(body, dict):
                body = {}
                entry[helix_blob.K_BODY] = body
            node = body.get(key)
            if not isinstance(node, dict):
                node = {}
                body[key] = node
            bodies.append((body, node))
        (split_body, split_node), (join_body, join_node) = bodies
        return split_body, join_body, split_node, join_node, grid

    def _lane_b_ready(self, dsp, place):
        """Make a place on lane B usable before a block goes there: a one-lane path gets the split and the mixer round
        the place (the page's drag-down, HX Edit's own split and mixer), and an existing split or mixer is moved out
        of the block's way (the split no later than the place, the mixer after it)."""
        split_body, join_body, split_node, join_node, grid = self._routing_bodies(dsp)
        has_split = bool(split_body.get(ROUTE_BRANCH))
        has_join = bool(join_body.get(ROUTE_BRANCH))
        lane_b = any(helix_blob.is_block(entry) for entry in grid[11:19])
        if not (has_split or has_join or lane_b):
            split_body[ROUTE_BRANCH] = True
            join_body[ROUTE_BRANCH] = True
            split_node[13] = max(1, place)       # (the unit keeps a split at gap 1 or later, never at 0)
            join_node[13] = max(place + 1, split_node[13] + 1)
            return
        if has_split and (not isinstance(split_node.get(13), int) or split_node[13] > place):
            split_node[13] = max(1, place)
        if has_join and (not isinstance(join_node.get(13), int) or join_node[13] < place + 1):
            join_node[13] = max(place + 1, split_node.get(13, 0) + 1 if has_split else 0)

    def _lane_b_empty(self, dsp):
        """A lane B that has lost its last block goes back to one lane: the split and the mixer stop being there
        (the demo's own cleanup after a remove)."""
        split_body, join_body, split_node, join_node, grid = self._routing_bodies(dsp)
        if any(helix_blob.is_block(entry) for entry in grid[11:19]):
            return
        if not split_body.get(ROUTE_BRANCH) and not join_body.get(ROUTE_BRANCH):
            return
        split_body[ROUTE_BRANCH] = False
        join_body[ROUTE_BRANCH] = False
        split_node[13] = 0
        join_node[13] = 0

    def _entry_of(self, block):
        """The blob entry behind a state block, or None for a block that is not in the grid."""
        dsp, ident = block.get('dsp'), str(block.get('id') or '')
        if dsp not in helix_blob.SECTION_DSP:
            return None
        grid = helix_blob.grid(self.sections, dsp)
        if ident == 'inputA':
            return grid[0]
        if ident == 'outputA':
            return grid[9]
        if ident == 'split':
            return grid[10]
        if ident == 'join':
            return grid[19]
        match = ident.startswith('block')
        if not match:
            return None
        position = int(ident[5:]) if ident[5:].isdigit() else -1
        lane, place = divmod(position, helix_blob.BLOCKS_PER_LANE)
        if place >= helix_blob.BLOCKS_PER_LANE or lane > 1:
            return None
        return grid[helix_blob.entry_index(lane, place)]

    # ---- writing the unit ---------------------------------------------------------------------------------

    def _refresh(self):
        """Rebuild the per-snapshot records from the blocks and re-read the selected block's values."""
        self.snapshot_values = self._device_snapshots(self.state['blocks'])
        self._sync_selected()

    def _push(self, previous=None):
        """Send the edited blob to the unit's edit buffer (0x15) and keep it as the state's own."""
        blob = helix_blob.encode(self.magic, self.sections, like=self.blob)
        self.editor.set_edit_buffer(blob, settle=0.4)
        if previous is not None and previous != blob:
            self._undo_blobs.append(previous)
            self._undo_blobs = self._undo_blobs[-40:]
            self._redo_blobs.clear()
        self.blob = blob
        # the unit keeps its edit buffer apart from the stored preset: after a write, the preset on it is edited
        self.current_preset['modified'] = True
        self.state['undoAt'] = len(self._undo_blobs)
        self.state['redo'] = bool(self._redo_blobs)

    def _param_unit_value(self, block, key, value):
        """(the parameter's index in the unit's order, its value as the unit keeps it): the page's value for a
        catalog parameter of a block, clamped to the catalog's range; raises LiveError when it is not one."""
        model = self.catalog.get('models', {}).get(block.get('model'), {})
        entry = self._entry_of(block)
        if entry is None:
            raise LiveError('That block is not in the unit’s preset.')
        param = next((item for item in model.get('params', []) if item.get('id') == key), None)
        if param is None:
            raise LiveError('That parameter is not on this model.')
        names = self.parameters_of(helix_blob.block_model(entry))
        if key in GRAMMAR_SWITCHES:
            if not isinstance(value, bool):
                raise LiveError('Invalid switch value.')
            return len(names) + GRAMMAR_SWITCHES.index(key), value
        if key not in names:
            raise LiveError('The unit does not keep that parameter.')
        index = names.index(key)
        if param.get('kind') == 'switch':
            if not isinstance(value, bool):
                raise LiveError('Invalid switch value.')
        else:
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise LiveError('Invalid parameter value.')
            low, high = param.get('min'), param.get('max')
            if isinstance(low, (int, float)) and isinstance(high, (int, float)):
                value = min(high, max(low, value))
            value = int(round(value)) if param.get('whole') else float(value)
        return index, value

    def _remember_snapshot_value(self, block, key, index, value):
        """Keep the current snapshot's record in step with an edit made on the unit's snapshot."""
        current = self.state.get('snapshot', helix_blob.snapshot_index(self.sections))
        position = self._grid_index_of(block)
        if position is None:
            return
        if key == '@enabled':
            helix_blob.set_snapshot_enabled(self.sections, current, block['dsp'], position, value)
            return
        record = helix_blob.snapshot_record(self.sections, block['dsp'], position, index)
        if record is not None:
            helix_blob.set_snapshot_value(self.sections, current, record['row'], value)

    def _live_set_value(self, block, request):
        key, value, phase = request.get('key'), request.get('value'), request.get('phase', 'single')
        model = self.catalog.get('models', {}).get(block.get('model'), {})
        entry = self._entry_of(block)
        if entry is None:
            return self._notice('That block is not in the unit’s preset.')
        previous = self.blob
        if key == '@enabled':
            if not model.get('bypass') or not isinstance(value, bool) or str(block['id']).startswith(('input', 'output')):
                return self._notice('Bypass is not available for this block.')
            helix_blob.set_block_enabled(entry, value)
            block['enabled'] = value
            self._remember_snapshot_value(block, key, None, value)
        elif key == '@stereo':
            if not model.get('stereo') or not isinstance(value, bool):
                return self._notice('There is no Mono/Stereo choice for this model.')
            model_id = self.variant_id(block['model'], value)
            if model_id is None:
                return self._notice('The unit has no such version of this model.')
            entry[helix_blob.K_BODY][helix_blob.K_BODY_MODEL][helix_blob.K_MODEL_ID] = model_id
            block['stereo'] = value
        else:
            try:
                index, value = self._param_unit_value(block, key, value)
            except LiveError as error:
                return self._notice(str(error))
            names = self.parameters_of(helix_blob.block_model(entry))
            values = helix_blob.block_values(entry)
            while len(values) <= index:
                values.append(False if index >= len(names) else 0.0)
            helix_blob.set_block_value(entry, index, value)
            self._remember_snapshot_value(block, key, index, value)
        block.setdefault('values', {})[key] = value
        if phase in (None, 'single', 'end'):
            self._push(previous if phase != 'end' else None)
            self._refresh()
            return self._messages()
        self._refresh()
        return [{'type': 'state', 'state': copy.deepcopy(self.state)}]

    def _live_model(self, block, value):
        symbol = value.get('symbol') if isinstance(value, dict) else None
        if not isinstance(symbol, str) or symbol not in (self.catalog.get('models') or {}):
            return self._notice('The model is not in the local HX Edit catalog.')
        kind = self.kind_of(symbol)
        if kind is None:
            return self._notice('Changing a block to that model is not supported yet in the live session.')
        stereo = value.get('stereo') if isinstance(value.get('stereo'), bool) else False
        model_id = self.variant_id(symbol, stereo)
        if model_id is None or self.symbol_of(model_id) == '':
            return self._notice('The unit has no such model.')
        entry = self._entry_of(block)
        if entry is None or not str(block['id']).startswith('block'):
            return self._notice('Only a block in the chain can change its model.')
        values = self._new_model_values(model_id, symbol)
        if values is None:
            return self._notice('The live session cannot place that model yet.')
        previous = self.blob
        enabled = block.get('enabled', True)
        replacement = helix_blob.new_block(model_id, kind, values, enabled=enabled)
        grid = helix_blob.grid(self.sections, block['dsp'])
        grid[self._grid_index(block)] = replacement
        block['model'] = symbol
        block.pop('stereo', None)
        if variant_of(self.symbol_of(model_id))[1] is not None:
            block['stereo'] = variant_of(self.symbol_of(model_id))[1]
        block['values'] = self._block_values(model_id, replacement)
        self.state['selected'] = {'dsp': block['dsp'], 'id': block['id']}
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_put_capture(self, block, slot, symbol=None):
        """Put a capture slot on a block (optionally making it the NAM engine) as one undoable edit."""
        if isinstance(slot, bool) or not isinstance(slot, int) or not 1 <= slot <= 128:
            return self._notice('Invalid capture slot.')
        if not str(block.get('id', '')).startswith('block'):
            return self._notice('Only a block in the chain can take a capture.')
        entry = self._entry_of(block)
        if entry is None:
            return self._notice('That block is not in the unit’s preset.')
        previous = self.blob
        if symbol and symbol != block.get('model'):
            if symbol not in (self.catalog.get('models') or {}):
                return self._notice('The model is not in the local HX Edit catalog.')
            kind = self.kind_of(symbol)
            if kind is None:
                return self._notice('The live session cannot place that model yet.')
            model_id = self.variant_id(symbol, False)
            if model_id is None or self.symbol_of(model_id) == '':
                return self._notice('The unit has no such model.')
            values = self._new_model_values(model_id, symbol)
            if values is None:
                return self._notice('The live session cannot place that model yet.')
            grid = helix_blob.grid(self.sections, block['dsp'])
            grid[self._grid_index(block)] = helix_blob.new_block(
                model_id, kind, values, enabled=block.get('enabled', True))
            entry = self._entry_of(block)
        if entry is None or not helix_blob.is_block(entry):
            return self._notice('That place is empty.')
        try:
            helix_blob.set_block_value(entry, 0, slot)
        except helix_blob.BlobError:
            # A model whose firmware reply carried no values cannot take a capture; do not invent one.
            return self._notice('This block has no capture knob to set.')
        block.setdefault('values', {})
        names = self.parameters_of(helix_blob.block_model(entry))
        if names:
            block['values'][names[0]] = slot
        block['slot'] = slot
        if symbol:
            block['model'] = symbol
            block.pop('stereo', None)
        self._push(previous)
        self._refresh()
        return self._messages()

    def _level_action(self, doing, arg):
        """Levels is wired by the Level adapter; without it the page gets an honest refusal."""
        adapter = getattr(self, 'levels', None)
        if adapter is None:
            return self._notice('Levels is not available in this session.')
        return adapter.handle(doing, arg)

    def _live_assign(self, value):
        """Controller and footswitch assignments (implemented by the live assignment adapter)."""
        adapter = getattr(self, 'assignments', None)
        if adapter is None:
            return self._notice('Assignments are not available in the live session yet.')
        return adapter.handle(value)

    def _new_model_values(self, model_id, symbol):
        """A new block's values in the unit's own order: the catalog's defaults, else the model definition's own (the
        hidden SyncSelect and TempoSync switch a delay keeps), and a trailing @trails for the blocks that have one."""
        model = (self.catalog.get('models') or {}).get(symbol) or {}
        known = {param.get('id'): param for param in model.get('params') or [] if param.get('id')}
        names = self.parameters_of(model_id)
        if not names:
            return None
        base, _stereo = variant_of(symbol)
        fallback = (self.defaults.get(symbol) or self.defaults.get(base) or {})
        values = []
        for name in names:
            param = known.get(name)
            value = param.get('default') if param is not None else fallback.get(name)
            if param is not None and param.get('kind') == 'switch':
                values.append(bool(value))
            elif isinstance(value, bool) or name.startswith('TempoSync'):
                values.append(bool(value))
            elif isinstance(value, int) and not isinstance(value, bool):
                values.append(int(value))
            elif isinstance(value, (int, float)):
                values.append(round(value) if param is not None and param.get('whole') else float(value))
            else:
                values.append(0.0)
        if '@trails' in known:
            values.append(bool(known['@trails'].get('default')))
        return values

    def _grid_index(self, block):
        position = int(str(block['id'])[5:])
        lane, place = divmod(position, helix_blob.BLOCKS_PER_LANE)
        return helix_blob.entry_index(lane, place)

    def _live_remove(self, block):
        if not str(block['id']).startswith('block'):
            return self._notice('Only a block in the chain can be removed.')
        grid = helix_blob.grid(self.sections, block['dsp'])
        index = self._grid_index(block)
        if not helix_blob.is_block(grid[index]):
            return self._notice('That block is not in the unit’s preset.')
        previous = self.blob
        grid[index] = helix_blob.empty_slot()
        if block.get('path') == 1:
            self._lane_b_empty(block['dsp'])
        self.state['blocks'] = self._device_blocks()
        if self.state.get('selected') == {'dsp': block['dsp'], 'id': block['id']}:
            self.state['selected'] = None
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_add(self, value):
        """Put a model into an empty place: {dsp, lane, place, symbol}."""
        if not isinstance(value, dict):
            return self._notice('Invalid request to add a block.')
        dsp, lane, place = value.get('dsp'), value.get('lane', value.get('path', 0)), value.get('place', value.get('position'))
        symbol = value.get('symbol')
        if dsp not in helix_blob.SECTION_DSP or not isinstance(symbol, str) or symbol not in (self.catalog.get('models') or {}):
            return self._notice('The model or the place is not available.')
        kind = self.kind_of(symbol)
        if kind is None:
            return self._notice('The live session cannot place that model yet.')
        if not (isinstance(lane, int) and isinstance(place, int) and 0 <= place < helix_blob.BLOCKS_PER_LANE and lane in (0, 1)):
            return self._notice('There is no such place in the chain.')
        model_id = self.variant_id(symbol, bool(value.get('stereo')))
        if model_id is None or self.symbol_of(model_id) == '':
            return self._notice('The unit has no such model.')
        values = self._new_model_values(model_id, symbol)
        if values is None:
            return self._notice('The live session cannot place that model yet.')
        grid = helix_blob.grid(self.sections, dsp)
        index = helix_blob.entry_index(lane, place)
        if helix_blob.is_block(grid[index]):
            return self._notice('That place is taken: pick an empty place in the chain.')
        previous = self.blob
        if lane == 1:
            self._lane_b_ready(dsp, place)
        grid[index] = helix_blob.new_block(model_id, kind, values, enabled=True)
        self.state['blocks'] = self._device_blocks()
        self.state['selected'] = {'dsp': dsp, 'id': f'block{lane * helix_blob.BLOCKS_PER_LANE + place}'}
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_move(self, value):
        """Move a block to another place of its DSP: {dsp, id, lane, place}."""
        block = self._find_block(value)
        lane, place = (value.get('lane'), value.get('place')) if isinstance(value, dict) else (None, None)
        if block is None or not str(block['id']).startswith('block'):
            return self._notice('The block is not in the unit’s preset.')
        if not (isinstance(lane, int) and isinstance(place, int) and lane in (0, 1) and 0 <= place < helix_blob.BLOCKS_PER_LANE):
            return self._notice('There is no such place in the chain.')
        grid = helix_blob.grid(self.sections, block['dsp'])
        source, target = self._grid_index(block), helix_blob.entry_index(lane, place)
        if source == target:
            return self._messages()
        if helix_blob.is_block(grid[target]):
            return self._notice('That place is taken: pick an empty place in the chain.')
        previous = self.blob
        was_lane_b = block.get('path') == 1
        if lane == 1:
            self._lane_b_ready(block['dsp'], place)
        grid[target], grid[source] = grid[source], helix_blob.empty_slot()
        if was_lane_b and lane == 0:
            self._lane_b_empty(block['dsp'])
        self.state['blocks'] = self._device_blocks()
        self.state['selected'] = {'dsp': block['dsp'], 'id': f'block{lane * helix_blob.BLOCKS_PER_LANE + place}'}
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_endpoint(self, value):
        """Where a path's input takes its signal / its output sends it: {dsp, id: inputA|inputB|outputA|outputB,
        value: the route word} (@input / @output in HX Edit's own terms)."""
        block = self._find_block(value, chain_only=False) if isinstance(value, dict) else None
        if block is None or block.get('id') not in ('inputA', 'inputB', 'outputA', 'outputB'):
            return self._notice('The unit’s input or output was not found.')
        route = value.get('value')
        kind = 'input' if block['id'].startswith('input') else 'output'
        limit = len(self.catalog.get(kind + 's') or [])
        if isinstance(route, bool) or not isinstance(route, int) or not 0 <= route < limit:
            return self._notice('That route is not in the local HX Edit catalog.')
        if block.get(kind) == route:
            return self._messages()
        previous = self.blob
        split_body, join_body, _split_node, _join_node, grid = self._routing_bodies(block['dsp'])
        if block['id'] == 'inputA':
            grid[0].setdefault(helix_blob.K_BODY, {})[INPUT_ROUTE] = route
        elif block['id'] == 'outputA':
            grid[9].setdefault(helix_blob.K_BODY, {})[OUTPUT_ROUTE] = route
        elif block['id'] == 'inputB':
            body = split_body.get(SPLIT_INPUT)
            if not isinstance(body, dict):
                body = {}
                split_body[SPLIT_INPUT] = body
            body[INPUT_ROUTE] = route
        else:
            body = join_body.get(JOIN_OUTPUT)
            if not isinstance(body, dict):
                body = {}
                join_body[JOIN_OUTPUT] = body
            body[OUTPUT_ROUTE] = route
        block[kind] = route
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_route(self, value):
        """Give lane B an input or an output of its own, or put the split / the mixer back: {dsp, id: split|join|
        inputB|outputB}. The split's flag is its body key 18, the mixer's match it (see _topology_word)."""
        if not isinstance(value, dict):
            return self._notice('Invalid routing request.')
        dsp, ident = value.get('dsp'), value.get('id')
        if dsp not in helix_blob.SECTION_DSP or ident not in ('split', 'join', 'inputB', 'outputB'):
            return self._notice('The routing node is not in the unit’s preset.')
        word = self._topology_word(dsp)
        if 'B' not in word:
            return self._notice('Add a parallel lane before changing this routing.')
        split_body, join_body, split_node, join_node, grid = self._routing_bodies(dsp)
        if ident == 'split' and not word.startswith('S'):
            return self._messages()
        if ident == 'inputB' and word.startswith('S'):
            return self._messages()
        if ident == 'join' and not word.endswith('J'):
            return self._messages()
        if ident == 'outputB' and word.endswith('J'):
            return self._messages()
        previous = self.blob
        if ident == 'split':                      # (give lane B its own input: the split is no longer there)
            split_body[ROUTE_BRANCH] = False
            split_node[13] = 0
            # (the unit only takes a lane B with a source: keep the input it would have got from lane A, or the
            #  first input, when it had none; a path already fed from path 1 may keep its own input word 0)
            lane_input = split_body.get(SPLIT_INPUT)
            if not isinstance(lane_input, dict):
                lane_input = {}
                split_body[SPLIT_INPUT] = lane_input
            if _route_input(lane_input) == 0:
                fallback = _route_input(grid[0].get(helix_blob.K_BODY) or {})
                if fallback == 0 and not self._fed_from_path_1(dsp):
                    fallback = 1
                if fallback:
                    lane_input[INPUT_ROUTE] = fallback
        elif ident == 'inputB':                   # (put the split back: lane B splits off lane A again)
            split_body[ROUTE_BRANCH] = True
            split_node[13] = 1                    # (the unit's own default for a split that comes back)
        elif ident == 'join':                     # (give lane B its own output: the mixer is no longer there)
            join_body[ROUTE_BRANCH] = False
            join_node[13] = 0
            lane_output = join_body.get(JOIN_OUTPUT)
            if not isinstance(lane_output, dict):
                lane_output = {}
                join_body[JOIN_OUTPUT] = lane_output
            if _route_output(lane_output) == 0:
                lane_output[OUTPUT_ROUTE] = _route_output(grid[9].get(helix_blob.K_BODY) or {}) or 1
        else:                                     # (put the mixer back: lane B mixes into lane A again)
            join_body[ROUTE_BRANCH] = True
            join_node[13] = helix_blob.BLOCKS_PER_LANE
        self.state['blocks'] = self._device_blocks()
        self._push(previous)
        self._refresh()
        return self._messages()

    def _fed_from_path_1(self, dsp):
        """Whether this DSP's path is fed by the first path's output (HX Edit's Path 2A / 2B / 2A+B route word)."""
        if dsp != 1:
            return False
        try:
            first = helix_blob.grid(self.sections, 0)[9].get(helix_blob.K_BODY) or {}
        except helix_blob.BlobError:
            return False
        return _route_output(first) in (2, 3, 4)

    def _live_split_type(self, value):
        """Change the split's model: {dsp, symbol}, one of HX Edit's Split Y, A/B, Crossover, Dynamic."""
        if not isinstance(value, dict):
            return self._notice('Invalid splitType parameter.')
        dsp, symbol = value.get('dsp'), value.get('symbol')
        if dsp not in helix_blob.SECTION_DSP or not isinstance(symbol, str) or symbol not in SPLIT_SYMBOLS:
            return self._notice('The split model is not in the catalog.')
        block = next((item for item in self.state['blocks'] if item.get('dsp') == dsp and item.get('id') == 'split'), None)
        if block is None or not self._topology_word(dsp).startswith('S'):
            return self._notice('There is no split on this DSP.')
        if block.get('model') == symbol:
            return self._messages()
        model_id = self.by_symbol.get(symbol)
        if model_id is None or self.symbol_of(model_id) != symbol:
            return self._notice('The unit has no such split model.')
        values = self._new_model_values(model_id, symbol)
        if values is None:
            return self._notice('The live session cannot place that split model yet.')
        previous = self.blob
        split_body, _join_body, split_node, _join_node, _grid = self._routing_bodies(dsp)
        split_node[8] = model_id
        bundle = split_node.get(7) if isinstance(split_node.get(7), dict) else {}
        bundle[helix_blob.K_COUNT] = len(values)
        bundle[helix_blob.K_COUNT_SHORT] = len(values)
        bundle[helix_blob.K_VALUES] = values
        split_node[7] = bundle
        self.state['blocks'] = self._device_blocks()
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_move_split(self, value):
        """Move the split or the mixer along lane A: {dsp, id: split|join, place: gap 0..8}. The split stays before
        the lane B blocks and the mixer after them, and the split before the mixer (the demo's own rule)."""
        if not isinstance(value, dict):
            return self._notice('Invalid moveSplit parameter.')
        dsp, ident, place = value.get('dsp'), value.get('id'), value.get('place')
        if dsp not in helix_blob.SECTION_DSP or ident not in ('split', 'join') or isinstance(place, bool) \
                or not isinstance(place, int) or not 0 <= place <= helix_blob.BLOCKS_PER_LANE:
            return self._notice('Invalid split or mixer position.')
        if ident == 'split' and place == 0:
            return self._notice('The split must sit at gap 1 or later.')   # (the unit normalizes 0 to 1)
        word = self._topology_word(dsp)
        if (ident == 'split' and not word.startswith('S')) or (ident == 'join' and not word.endswith('J')):
            return self._notice(f'Node {ident} is not in this DSP.')
        node = next((item for item in self.state['blocks'] if item.get('dsp') == dsp and item.get('id') == ident), None)
        if node is None:
            return self._notice(f'Node {ident} is not in this DSP.')
        if node.get('position') == place:
            return self._messages()
        split = next((item for item in self.state['blocks'] if item.get('dsp') == dsp and item.get('id') == 'split'), None)
        join = next((item for item in self.state['blocks'] if item.get('dsp') == dsp and item.get('id') == 'join'), None)
        split_pos = place if ident == 'split' else (split['position'] if word.startswith('S') and split else 0)
        join_pos = place if ident == 'join' else (join['position'] if word.endswith('J') and join else helix_blob.BLOCKS_PER_LANE)
        lane_b = [item['position'] for item in self.state['blocks'] if item.get('dsp') == dsp
                  and item.get('path') == 1 and str(item.get('id', '')).startswith('block')]
        if lane_b and (split_pos > min(lane_b) or join_pos < max(lane_b) + 1):
            return self._notice('The split or mixer cannot straddle the lane B blocks.')
        if split_pos >= join_pos:
            return self._notice('The split must stay before the mixer.')
        previous = self.blob
        split_body, join_body, split_node, join_node, _grid = self._routing_bodies(dsp)
        node_body = split_node if ident == 'split' else join_node
        node_body[13] = place
        node['position'] = place
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_snapshot(self, value):
        count = len(self.state.get('snapshots') or [])
        if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value < count:
            return self._notice('Invalid snapshot.')
        if value == self.state.get('snapshot', 0):
            return self._messages()
        previous = self.blob
        try:
            helix_blob.apply_snapshot(self.sections, value)
        except helix_blob.BlobError as error:
            return self._notice(str(error))
        self.state['snapshot'] = value
        self.state['blocks'] = self._device_blocks()
        self.state['topology'] = [self._topology_word(dsp) for dsp in (0, 1)]
        self.snapshot_values = self._device_snapshots(self.state['blocks'])
        self._sync_selected()
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_snap_value(self, block, value):
        if not isinstance(value, dict):
            return self._notice('Invalid snapshot value.')
        index = value.get('snapshot')
        count = len(self.state.get('snapshots') or [])
        if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < count:
            return self._notice('The snapshot is not in the unit’s preset.')
        if self.state.get('selected') != {'dsp': block['dsp'], 'id': block['id']}:
            return self._notice('Select the block before editing its snapshots.')
        key, new_value = value.get('key'), value.get('value')
        current = self.state.get('snapshot', helix_blob.snapshot_index(self.sections))
        position = self._grid_index_of(block)
        previous = self.blob
        if key == '@enabled':
            model = self.catalog.get('models', {}).get(block.get('model'), {})
            if not model.get('bypass') or not isinstance(new_value, bool):
                return self._notice('Invalid bypass value.')
            if not isinstance(position, int) or not helix_blob.set_snapshot_enabled(self.sections, index, block['dsp'], position, new_value):
                return self._notice('The unit has no snapshot record for that block.')
            if index == current:
                entry = self._entry_of(block)
                if entry is None:
                    return self._notice('That block is not in the unit’s preset.')
                helix_blob.set_block_enabled(entry, new_value)
                block['enabled'] = new_value
        else:
            try:
                param_index, new_value = self._param_unit_value(block, key, new_value)
            except LiveError as error:
                return self._notice(str(error))
            if not isinstance(position, int):
                return self._notice('The unit has no snapshot record for that parameter.')
            record = helix_blob.snapshot_record(self.sections, block['dsp'], position, param_index)
            if record is None:
                return self._notice('That parameter is not moved by snapshots on this preset.')
            if not helix_blob.set_snapshot_value(self.sections, index, record['row'], new_value):
                return self._notice('The unit has no snapshot record for that parameter.')
            if index == current:
                entry = self._entry_of(block)
                if entry is None:
                    return self._notice('That block is not in the unit’s preset.')
                helix_blob.set_block_value(entry, param_index, new_value)
                block.setdefault('values', {})[key] = new_value
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_rename(self, value):
        if not isinstance(value, dict):
            return self._notice('Invalid rename.')
        what = value.get('what')
        if what == 'preset':
            return self._rename_stored_preset(value)
        if what != 'snapshot':
            return self._notice('Unknown rename request.')
        index, name = value.get('index'), value.get('name')
        count = len(self.state.get('snapshots') or [])
        if (isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < count
                or not isinstance(name, str) or not 1 <= len(name) <= 10
                or not all(0x20 <= ord(char) < 0x7f for char in name) or name != name.rstrip()):
            return self._notice('Invalid snapshot name.')
        if self.state['snapshots'][index] == name:
            return self._messages()
        previous = self.blob
        try:
            helix_blob.set_snapshot_name(self.sections, index, name)
        except helix_blob.BlobError as error:
            return self._notice(str(error))
        self.state['snapshots'][index] = name
        self._push(previous)
        self._refresh()
        return self._messages()

    def _rename_stored_preset(self, value):
        """Rename the preset's stored copy (after Save), then read the setlist's names back to confirm it."""
        setlist, number, name = value.get('setlist'), value.get('number'), value.get('name')
        if (isinstance(setlist, bool) or not isinstance(setlist, int) or not 0 <= setlist < 8
                or isinstance(number, bool) or not isinstance(number, int) or not 0 <= number < 128
                or not isinstance(name, str) or not 1 <= len(name) <= 16
                or not all(0x20 <= ord(char) < 0x7f for char in name)):
            return self._notice('Invalid preset name.')
        if len(name) != len(name.rstrip()):
            return self._notice('Invalid preset name.')
        attempt = {'setlist': setlist, 'number': number, 'name': name, 'state': 'asked'}
        self._preset_rename = attempt
        try:
            self.editor.rename_preset(setlist, number, name)
        except floor_usb.FloorUsbError as error:
            attempt['state'] = 'failed'
            attempt['error'] = str(error)
            self.state['presetRename'] = dict(attempt)
            return self._messages()
        names, deadline = None, time.monotonic() + 3.0
        while True:
            try:
                names = self.editor.preset_names(setlist)
            except floor_usb.FloorUsbError as error:
                attempt['state'] = 'failed'
                attempt['error'] = str(error)
                break
            if number < len(names) and names[number] == name:
                attempt['state'] = 'ok'
                break
            if time.monotonic() >= deadline:
                attempt['state'] = 'failed'
                break
            time.sleep(0.1)
        if attempt['state'] == 'ok':
            current_setlist = self.current_preset.get('setlist', 0)
            current_number = self.current_preset.get('preset', 0)
            if setlist == current_setlist and number == current_number:
                self.current_preset['name'] = name
                self.state['preset']['name'] = name
            if setlist == current_setlist and isinstance(names, list):
                self.state['presets'] = list(names)
        self.state['presetRename'] = dict(attempt)
        return self._messages()

    def _live_tempo(self, value):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 40.0 <= value <= 250.0:
            return self._notice('The tempo must be between 40 and 250 BPM.')
        previous = self.blob
        section = self.sections.get(5)
        if not isinstance(section, dict):
            return self._notice('The unit’s preset has no tempo section.')
        section[helix_blob.K_TEMPO] = float(value)
        self.state['tempo'] = float(value)
        for snapshot in (self.sections.get(10) or {}).get(helix_blob.K_SNAPSHOTS) or []:
            if isinstance(snapshot, dict):
                snapshot[helix_blob.SNAPSHOT_TEMPO] = float(value)
        self._push(previous)
        self._refresh()
        return self._messages()

    def _live_preset(self, value):
        """Switch the unit to a stored preset: a number in the loaded setlist, 'previous' / 'next' (the top bar's
        arrows, wrapping in the setlist), or {setlist, number} (a preset of another setlist)."""
        setlist = self.current_preset.get('setlist', 0)
        number = self.current_preset.get('preset', 0)
        if isinstance(value, str) and value in ('previous', 'next'):
            count = len(self.editor.preset_names(setlist))
            if count < 1:
                return self._notice('The unit did not send this setlist’s presets.')
            number = (number + (1 if value == 'next' else -1)) % count
        elif isinstance(value, dict):
            setlist, number = value.get('setlist', setlist), value.get('number')
        elif isinstance(value, int) and not isinstance(value, bool):
            number = value
        else:
            return self._notice('Invalid preset request.')
        if isinstance(number, bool) or isinstance(setlist, bool) or not isinstance(setlist, int) \
                or not isinstance(number, int) or not 0 <= setlist < 8 or not 0 <= number < 128:
            return self._notice('That preset is not on the unit.')
        if (setlist, number) == (self.current_preset.get('setlist', 0), self.current_preset.get('preset', 0)):
            return self._messages()
        self._undo_blobs.clear()
        self._redo_blobs.clear()
        self.current_preset = self.editor.load_preset(number, setlist=setlist, settle=0.8)
        self._looking = None
        self.adopt(self.editor.edit_buffer())
        return self._messages()

    def _live_setlist(self, value):
        """Show another setlist's preset names without loading one (the Presets list's setlist tabs)."""
        index = value.get('setlist') if isinstance(value, dict) else None
        if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < 8:
            return self._notice('Invalid setlist.')
        names = self._setlist_names
        if names is None:
            try:
                names = self.editor.setlist_names()
            except (AttributeError, floor_usb.FloorUsbError):
                names = []
            self._setlist_names = names
        if not names:
            return self._notice('The unit did not send its setlist names.')
        if not 0 <= index < len(names):
            return self._notice('That setlist is not on this unit.')
        loaded = self.current_preset.get('setlist', 0)
        if index == loaded:
            self._looking = None
        else:
            try:
                found = self.editor.preset_names(index)
            except floor_usb.FloorUsbError:
                self._looking = {'setlist': index, 'state': 'failed', 'names': []}
            else:
                self._looking = {'setlist': index, 'state': 'ok', 'names': list(found)}
        self.state.setdefault('setlists', {'names': list(names), 'shown': loaded})
        self.state['setlists']['shown'] = index
        self.state['looking'] = copy.deepcopy(self._looking) if self._looking else None
        return self._messages()

    def _live_save(self, value):
        """Save the edit buffer into its stored slot on the Floor (HX Edit's File > Save Preset): a flash write. The
        page asks it only after the user has confirmed ({'confirm': true}); without that flag nothing is sent."""
        if not isinstance(value, dict) or value.get('confirm') is not True:
            return self._notice('Saving to the unit needs the page’s confirmation.')
        preset = self.state.get('preset') or {}
        setlist = self.current_preset.get('setlist', preset.get('setlist', 0))
        number = self.current_preset.get('preset', preset.get('number', 0))
        name = self.current_preset.get('name') or preset.get('name') or ''
        try:
            self.editor.save_preset(setlist, number, name)
        except floor_usb.FloorUsbError as error:
            return self._notice(f'The unit did not save the preset: {error}')
        self.current_preset['modified'] = False
        return self._messages()

    def _history_step(self, undo):
        source, target = (self._undo_blobs, self._redo_blobs) if undo else (self._redo_blobs, self._undo_blobs)
        if not source:
            return self._notice('There is nothing to undo.' if undo else 'There is nothing to redo.')
        target.append(self.blob)
        blob = source.pop()
        self.blob = blob
        self.magic, self.sections = helix_blob.decode(blob)
        self.editor.set_edit_buffer(blob, settle=0.4)
        self.state = self._device_state()
        self.snapshot_values = self._device_snapshots(self.state['blocks'])
        selected = next((block for block in self.state['blocks']
                         if str(block['id']).startswith('block')), self.state['blocks'][0] if self.state['blocks'] else None)
        self.state['selected'] = {'dsp': selected['dsp'], 'id': selected['id']} if selected else None
        self._sync_selected()
        self.state['undoAt'] = len(self._undo_blobs)
        self.state['redo'] = bool(self._redo_blobs)
        return self._messages()

    # ---- the page's asks ----------------------------------------------------------------------------------

    def _handle(self, request):
        if not isinstance(request, dict) or not isinstance(request.get('name'), str):
            return self._notice('Invalid request.')
        name, value = request['name'], request.get('value')
        if name in ('undo', 'redo'):
            return self._history_step(undo=name == 'undo')
        if name == 'set':
            block = self._find_block(value)
            if block is None:
                return self._notice('The block is not in the unit’s preset.')
            if self.state.get('selected') != {'dsp': block['dsp'], 'id': block['id']}:
                return self._notice('Select the block before editing its parameters.')
            return self._live_set_value(block, value)
        if name == 'model':
            block = self._find_block(value)
            return self._notice('The block is not in the unit’s preset.') if block is None else self._live_model(block, value)
        if name == 'remove':
            block = self._find_block(value)
            return self._notice('The block is not in the unit’s preset.') if block is None else self._live_remove(block)
        if name == 'add':
            return self._live_add(value)
        if name == 'move':
            return self._live_move(value)
        if name == 'tempo':
            return self._live_tempo(value)
        if name == 'endpoint':
            return self._live_endpoint(value)
        if name == 'route':
            return self._live_route(value)
        if name == 'splitType':
            return self._live_split_type(value)
        if name == 'moveSplit':
            return self._live_move_split(value)
        if name == 'snapshot':
            return self._live_snapshot(value)
        if name == 'snapValue':
            block = self._find_block(value)
            if block is None:
                return self._notice('The block is not in the unit’s preset.')
            return self._live_snap_value(block, value)
        if name == 'rename':
            return self._live_rename(value)
        if name == 'setlist':
            return self._live_setlist(value)
        if name == 'preset':
            return self._live_preset(value)
        if name == 'reload':
            # (the unit's own preset again: a preset changed on the hardware, or edits thrown away)
            self._undo_blobs.clear()
            self._redo_blobs.clear()
            return self.reload()
        if name == 'save':
            return self._live_save(value)
        if name == 'levels':
            return self.slots.handle_levels(value)
        if name == 'library':
            return self.slots.handle_library(value)
        if name == 'clear':
            slots = value.get('slots') if isinstance(value, dict) else None
            return self.slots._do_clear(slots if isinstance(slots, list) else [])
        if name == 'prefs':
            return self.slots.handle_prefs(value)
        if name == 'tone':
            doing = value.get('do') if isinstance(value, dict) else None
            if doing == 'choose':
                return self.library_backend.tone_choose()
            if doing == 'cancel':
                return self.library_backend.tone_cancel()
            return [{'type': 'tone', 'tone': self.library_backend.tone.status}]
        if name == 'capture':
            block = self._find_block(value)
            if block is None:
                return self._notice('The block is not in the unit’s preset.')
            slot = value.get('slot') if isinstance(value, dict) else None
            return self._live_put_capture(block, slot, 'HD2_AmpNAMLite')
        if name == 'ir':
            block = self._find_block(value)
            if block is None:
                return self._notice('The block is not in the unit’s preset.')
            slot = value.get('slot') if isinstance(value, dict) else None
            return self._live_put_capture(block, slot)
        if name == 'assign':
            return self._live_assign(value)
        if name == 'floor':
            return self.floor.handle(value)
        if name == 'lookSave':
            return self.floor.save_look()
        return super()._handle(request)

    def _live_library_session(self, value):
        """Open or close the library page's Floor-actions session without touching demo-only library data."""
        if not isinstance(value, dict):
            return self._notice('Invalid library action.')
        if value.get('do') == 'close':
            return [{'type': 'session', 'kind': 'closed', 'data': {}}]
        if value.get('do') == 'open' and value.get('page') == 'library':
            return [{'type': 'session', 'kind': 'status', 'data': {
                'navigation': True, 'can_install': False, 'can_audition': False, 'busy': False, 'trial': None,
                'replace': [], 'can_train': False, 'can_optimize': False, 'levelPage': False,
                'text': 'The live Workbench does not read the unit’s NAM captures or IR slots yet.'}}]
        return self._notice('That action needs the Floor or the audio engine.')

    def device_status(self):
        """What the page's live banner shows: the unit, its preset and whether it has unsaved changes. The page asks
        every 5 s, so this also takes the unit's own state again when it changed (a preset switched or a knob turned
        on the Floor itself, or a write of ours the unit normalized). `changed` tells that page to load the new state."""
        try:
            changed = self._poll_unit()
        except Exception as error:                                    # (the unit unplugged, gone busy, …)
            return {'live': False, 'error': str(error)}
        return {'live': True, 'model': self.model, 'name': self.current_preset.get('name', ''),
                'preset': self.current_preset.get('preset', 0), 'setlist': self.current_preset.get('setlist', 0),
                'modified': bool(self.current_preset.get('modified')), 'changed': changed}

    def _poll_unit(self):
        """Adopt what the unit says now when it is not what this session shows: a preset switched on the unit, a knob
        turned on it, a preset name changed, or the unit's own reading after one of our 0x15 writes."""
        with self._lock:
            current = self.editor.current()
            same_preset = ((current.get('setlist'), current.get('preset'), current.get('name'))
                           == (self.current_preset.get('setlist'), self.current_preset.get('preset'),
                               self.current_preset.get('name')))
            if not same_preset:
                self._undo_blobs.clear()
                self._redo_blobs.clear()
                self.current_preset = current
                self._looking = None
                self.adopt(self.editor.edit_buffer())
                return True
            blob = self.editor.edit_buffer()
            if blob != self.blob or bool(current.get('modified')) != bool(self.current_preset.get('modified')):
                self.current_preset = current
                self.adopt(blob)
                return True
        return False

    def close(self):
        port = getattr(self.editor, 'port', None)
        if port is not None and hasattr(port, 'stop_heartbeat'):
            port.stop_heartbeat()
        try:
            self.editor.close()
        except Exception:
            pass


def _route_input(body):
    """Where an input takes its signal (its @input route word), from the entry body."""
    value = body.get(INPUT_ROUTE) if isinstance(body, dict) else None
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def _route_output(body):
    """Where an output sends its signal (its @output route word)."""
    value = body.get(OUTPUT_ROUTE) if isinstance(body, dict) else None
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def _place(entry):
    """The gap a split or a mixer sits in (body key 13), 0 when the unit does not say."""
    value = entry.get(13) if isinstance(entry, dict) else None
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def _block_at(body, names):
    """An end's own values ({2, 3, 4} under key 7 of its body) by name."""
    values = body.get(ENTRY_VALUES) if isinstance(body, dict) else None
    listed = values.get(helix_blob.K_VALUES) if isinstance(values, dict) else None
    if not isinstance(listed, list):
        return {}
    return {name: listed[index] for index, name in enumerate(names) if index < len(listed)}


def _has_block_values(entry):
    body = entry.get(helix_blob.K_BODY) if isinstance(entry, dict) else None
    values = body.get(helix_blob.K_BODY_VALUES) if isinstance(body, dict) else None
    return isinstance(values, dict) and isinstance(values.get(helix_blob.K_VALUES), list)
