"""Controller, footswitch and snapshot assignments for the live session.

The legacy page read these from HX Edit's memory.  The unit's edit-buffer document carries the same assignment tables,
so this module reads them with helix_assign, merges the selected block's state, and writes with the document (or the
small footswitch opcodes, for labels and colours).
"""
from __future__ import annotations

import copy
import threading

import helix_assign
import helix_blob


ASSIGN_OP = 37
ASSIGN_MIN_OP = 65
ASSIGN_MAX_OP = 66
ASSIGN_CC_OP = 64
FOOTSWITCH_OP = 33
SWITCH_TYPE_OP = 58
SWITCH_LABEL_OP = 59
SWITCH_LABEL_CLEAR_OP = 60
SWITCH_COLOUR_OP = 61
SWITCH_COLOUR_AUTO_OP = 62

K_SWITCH, K_MOMENTARY, K_NAME, K_LED = 102, 65, 109, 66


def _text(value):
    if isinstance(value, bytes):
        return value.split(b'\0', 1)[0].decode('utf-8', 'replace')
    return value if isinstance(value, str) else ''


class LiveAssignments:
    def __init__(self, session):
        self.session = session
        self._lock = threading.RLock()
        self._switches = {}

    # ---- reading ------------------------------------------------------------------------------
    def _block(self):
        state = self.session.state or {}
        selected = state.get('selected')
        if not isinstance(selected, dict):
            return None
        block = self.session._find_block(selected, chain_only=False)
        if block is None or not str(block.get('id', '')).startswith('block'):
            return None
        return block

    def _flat(self, block):
        position = self.session._grid_index_of(block)
        return None if position is None else block['dsp'] * helix_assign.GRID_SIZE + position

    def _params(self, block):
        model = (self.session.catalog.get('models') or {}).get(block.get('model')) or {}
        return [param for param in model.get('params') or [] if isinstance(param, dict) and param.get('id')]

    def _read_switch(self, number):
        """The unit's own footswitch configuration (label, colour, momentary), cached for this preset."""
        key = (self.session.current_preset.get('setlist'), self.session.current_preset.get('preset'), number)
        with self._lock:
            if key in self._switches:
                return self._switches[key]
        found = {}
        try:
            channel = getattr(self.session.editor, 'editor', None)
            if channel is not None:
                reply = channel.request(FOOTSWITCH_OP, {K_SWITCH: number})
                if isinstance(reply, dict):
                    found = {'label': _text(reply.get(K_NAME)), 'momentary': bool(reply.get(K_MOMENTARY)),
                             'color': reply.get(K_LED) if isinstance(reply.get(K_LED), int) else 0}
        except Exception:
            found = {}
        with self._lock:
            self._switches[key] = found
        return found

    def forget(self):
        with self._lock:
            self._switches.clear()

    def apply_to_state(self):
        """Merge section 4's controller controls, snapshots and the bypass footswitch into state['assign']."""
        block = self._block()
        assignment = (self.session.state or {}).get('assign')
        if block is None or not isinstance(assignment, dict):
            return
        params = self._params(block)
        flat = self._flat(block)
        grid = self.session._grid_index_of(block)
        if flat is None or grid is None:
            return
        controls = helix_assign.controls_for(self.session.sections, block['dsp'], grid, len(params))
        result = {}
        for index, param in enumerate(params):
            control = controls.get(index) or {'controller': 0, 'min': 0.0, 'max': 1.0, 'cc': 0}
            result[param['id']] = {'controller': control['controller'], 'min': control['min'],
                                   'max': control['max'], 'cc': control['cc'], 'snapshotOff': False}
        assignment['controls'] = result

        # The snapshot rows the Workbench's Snapshot values tab shows.
        snapshots = []
        identity = self.session._identity(block)
        for index, row in enumerate(self.session.snapshot_values):
            record = row.get(identity) if isinstance(row, dict) else None
            record = record if isinstance(record, dict) else {}
            snapshots.append({'on': record.get('enabled', True), 'values': copy.deepcopy(record.get('values') or {})})
        assignment['snapshots'] = snapshots

        footswitch = {'index': None, 'label': '', 'color': 0, 'momentary': False, 'enabled': True, 'cc': 0}
        for item in helix_assign.for_block(self.session.sections, flat):
            if item['kind'] == 'bypass':
                number = helix_assign.footswitch_for_source(item['source'])
                if number is not None:
                    footswitch['index'] = number
                    footswitch['cc'] = item.get('cc') or 0
                elif item['source'] == helix_assign.MIDI_CC_SOURCE:
                    footswitch['cc'] = item.get('cc') or 0
        if footswitch['index'] is not None:
            found = self._read_switch(int(footswitch['index']))
            footswitch['label'] = found.get('label') or ''
            footswitch['color'] = found.get('color') or 0
            footswitch['momentary'] = bool(found.get('momentary'))
        assignment['footswitch'] = footswitch
        self.session.state['assign'] = assignment

    # ---- writing ------------------------------------------------------------------------------
    def _push(self, previous):
        self.session._push(previous)
        self.session._refresh()
        self.forget()
        return self.session._messages()

    def _reread(self, selected):
        """After a switch-config opcode, read the unit's document back without losing the picked block."""
        try:
            blob = self.session.editor.edit_buffer()
            self.session.adopt(blob)
            if selected:
                self.session.state['selected'] = dict(selected)
                self.session._sync_selected()
        except Exception as error:
            self.session.trace(f'floor live: could not read the edit buffer after an assignment write ({error})')
        self.forget()
        return self.session._messages()

    def _param(self, block, key):
        for index, param in enumerate(self._params(block)):
            if param.get('id') == key:
                return index, self._params(block)
        return None, self._params(block)

    def _switch_op(self, opcode, args, selected):
        try:
            channel = getattr(self.session.editor, 'editor', None)
            if channel is None:
                return self.session._notice('This unit has no footswitch settings available.')
            channel.request(opcode, args)
        except Exception as error:
            return self.session._notice(str(error))
        return self._reread(selected)

    def _set_midi_bypass(self, flat, cc):
        """Keep a footswitch bypass while adding the separate MIDI In bypass (the codec's helper moves one)."""
        sections = self.session.sections
        by_source = sections.get(helix_assign.ASSIGNMENTS_SECTION)
        if by_source is None:
            by_source = []
            sections[helix_assign.ASSIGNMENTS_SECTION] = by_source
        if not isinstance(by_source, list):
            return False
        if cc == 0:
            return helix_assign.assign_bypass(sections, flat, helix_assign.MIDI_CC_SOURCE, False)
        entries = helix_assign._ensure_source(by_source, helix_assign.MIDI_CC_SOURCE)
        if entries is None:
            return False
        existing = next((item for item in entries
                         if isinstance(item, dict) and isinstance(item.get(1), dict)
                         and item[1].get(helix_assign.K_BLOCK) == flat
                         and helix_assign.K_BYPASS in item[1]), None)
        if existing is not None:
            existing[1][helix_assign.K_KIND] = cc
            existing[1][helix_assign.K_CC] = cc
        else:
            inner = {helix_assign.K_SOURCE: helix_assign.MIDI_CC_SOURCE,
                     helix_assign.K_KIND: cc, helix_assign.K_MIN: None, helix_assign.K_MAX: None,
                     helix_assign.K_TARGET_TYPE: 2, helix_assign.K_BLOCK: flat,
                     helix_assign.K_BYPASS: 5, helix_assign.K_CC: cc, helix_assign.K_FLAG: False}
            entries.append({helix_assign.K_PLACE: helix_assign._next_place(entries), 1: inner})
        sections[helix_assign.ASSIGNMENTS_SECTION] = by_source
        return True

    def handle(self, value):
        if not isinstance(value, dict):
            return self.session._notice('Invalid assignment request.')
        block = self._block()
        if block is None:
            return self.session._notice('Select a chain block before editing its assignments.')
        state = self.session.state
        if state.get('selected') != {'dsp': block['dsp'], 'id': block['id']}:
            return self.session._notice('Select the block before editing its assignments.')
        field, key, new_value = value.get('field'), value.get('key'), value.get('value')
        assignment = state.get('assign') or {}
        flat = self._flat(block)
        grid = self.session._grid_index_of(block)
        if flat is None or grid is None:
            return self.session._notice('That block has no assignments.')
        previous = self.session.blob
        if field in ('controller', 'min', 'max', 'cc'):
            index, params = self._param(block, key)
            if index is None:
                return self.session._notice('That control is not on this block.')
            current = (assignment.get('controls') or {}).get(key) or {}
            source = current.get('controller', 0)
            if field == 'controller':
                if isinstance(new_value, bool) or not isinstance(new_value, int) or not 0 <= new_value <= 19:
                    return self.session._notice('Invalid controller.')
                source = new_value
                ok = helix_assign.set_controller(self.session.sections, block['dsp'], grid, index,
                                                 len(params), source,
                                                 min=current.get('min'), max=current.get('max'),
                                                 cc=current.get('cc') if source == helix_assign.MIDI_CC_SOURCE else None)
            elif field in ('min', 'max'):
                if source == 0:
                    return self.session._notice('Assign a controller before setting its range.')
                if isinstance(new_value, bool) or not isinstance(new_value, (int, float)):
                    return self.session._notice('Invalid control value.')
                lower = float(new_value) if field == 'min' else current.get('min')
                upper = float(new_value) if field == 'max' else current.get('max')
                if lower is None or upper is None or lower > upper:
                    return self.session._notice('The controller range is not valid.')
                ok = helix_assign.set_controller(self.session.sections, block['dsp'], grid, index,
                                                 len(params), source, min=lower, max=upper,
                                                 cc=current.get('cc') if source == helix_assign.MIDI_CC_SOURCE else None)
            else:                                             # MIDI CC number for a parameter
                if source != helix_assign.MIDI_CC_SOURCE:
                    return self.session._notice('Choose MIDI CC as the controller first.')
                if isinstance(new_value, bool) or not isinstance(new_value, int) or not 0 <= new_value <= 127:
                    return self.session._notice('Invalid CC number.')
                ok = helix_assign.set_controller(self.session.sections, block['dsp'], grid, index,
                                                 len(params), source, min=current.get('min'),
                                                 max=current.get('max'), cc=new_value)
            if not ok:
                return self.session._notice('The unit’s assignment table cannot hold that change.')
            return self._push(previous)

        if field == 'fsIndex':
            if isinstance(new_value, bool) or not isinstance(new_value, int) or not 1 <= new_value <= 11:
                return self.session._notice('Choose a Helix Floor footswitch from 1 to 11.')
            for item in helix_assign.for_block(self.session.sections, flat):
                number = helix_assign.footswitch_for_source(item['source'])
                if item['kind'] == 'bypass' and number is not None and number != new_value:
                    helix_assign.set_bypass_footswitch(self.session.sections, flat, number, False)
            ok = helix_assign.set_bypass_footswitch(self.session.sections, flat, new_value, True)
            if not ok:
                return self.session._notice('The unit cannot put that bypass on the footswitch.')
            return self._push(previous)

        if field == 'fsMomentary':
            number = (assignment.get('footswitch') or {}).get('index')
            if number is None or not isinstance(new_value, bool):
                return self.session._notice('Choose a footswitch first.')
            return self._switch_op(SWITCH_TYPE_OP, {K_SWITCH: int(number) - 1, K_MOMENTARY: new_value},
                                   state.get('selected'))

        if field == 'fsLabel':
            number = (assignment.get('footswitch') or {}).get('index')
            if number is None:
                return self.session._notice('Choose a footswitch first.')
            text = '' if new_value is None else str(new_value)
            if len(text) > 16 or any(ord(char) < 32 or ord(char) > 126 for char in text):
                return self.session._notice('The footswitch label must be at most 16 ASCII characters.')
            if text:
                return self._switch_op(SWITCH_LABEL_OP, {K_SWITCH: int(number) - 1, K_NAME: text},
                                       state.get('selected'))
            return self._switch_op(SWITCH_LABEL_CLEAR_OP, {K_SWITCH: int(number) - 1}, state.get('selected'))

        if field == 'fsColor':
            number = (assignment.get('footswitch') or {}).get('index')
            if number is None:
                return self.session._notice('Choose a footswitch first.')
            colours = self.session.catalog.get('ledColors') or []
            if isinstance(new_value, bool) or not isinstance(new_value, int) \
                    or not 0 <= new_value < max(1, len(colours)):
                return self.session._notice('Invalid LED colour.')
            if new_value == 0:
                return self._switch_op(SWITCH_COLOUR_AUTO_OP, {K_SWITCH: int(number) - 1}, state.get('selected'))
            return self._switch_op(SWITCH_COLOUR_OP, {K_SWITCH: int(number) - 1, K_LED: new_value},
                                   state.get('selected'))

        if field == 'fsCc':
            if isinstance(new_value, bool) or not isinstance(new_value, int) or not 0 <= new_value <= 127:
                return self.session._notice('Invalid CC number.')
            # The document's bypass CC is the MIDI In value.  A bypass can be on a footswitch and MIDI at once.
            ok = self._set_midi_bypass(flat, new_value)
            if not ok:
                return self.session._notice('The unit’s assignment table cannot hold that change.')
            return self._push(previous)

        return self.session._notice('That assignment is not available in the live session yet.')
