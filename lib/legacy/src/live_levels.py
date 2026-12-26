"""Level presets over the live USB session.

The legacy page's Level tool called HX Edit's own level actions.  This is the direct-USB equivalent for the common
case the Workbench already presents: measure and trim each final output block's Level (dB) per snapshot, silently
through USB 7/8 and USB 1/2, and put the routing back afterwards.  It uses the same meter and loudness helpers as the
legacy Level flow, but edits the l6-helix document directly.
"""
from __future__ import annotations

import copy
import json
import math
import threading
import time
import traceback
from datetime import datetime
from pathlib import Path
from uuid import uuid4

import helix_assign
import helix_blob
import nam_level
import nam_level_flow
import nam_library

USB_78, USB_12 = 16, 10
SNAPSHOTS_SOURCE = 19
OUTPUT_SYMBOL = 'HD2_AppDSPFlowOutput'
GAIN_MIN, GAIN_MAX = -120.0, 20.0


class LevelError(Exception):
    pass


class LiveLevels:
    def __init__(self, session, slots):
        self.session = session
        self.slots = slots
        self.backend = session.library_backend
        self._lock = threading.RLock()
        self._cancel = threading.Event()
        self._thread = None
        self._running = None
        self._rows = []
        self._skipped = {}
        self._progress = ''
        self._fraction = None
        self._message = ''
        self._error = None
        self._undo = None
        self._undo_file = Path(nam_library.FOLDER).parent / 'live-level-undo.json'
        self._load_undo()

    # ---- state the page draws -----------------------------------------------------------------
    def _current(self):
        state = self.session.state or {}
        preset = state.get('preset') or {}
        return {'preset': {'setlist': preset.get('setlist'), 'preset': preset.get('number'),
                           'name': preset.get('name', '')},
                'snapshot': (state.get('snapshot') or 0) + 1,
                'snapshots': [{'number': index + 1, 'name': name}
                              for index, name in enumerate(state.get('snapshots') or [])]}

    def _inputs(self):
        try:
            data = nam_level.load_guitars()
            guitars = [{'id': item.get('id'), 'name': item.get('name'), 'peak': item.get('peak'),
                        'when': item.get('when')} for item in data.get('guitars') or []]
            return {'guitars': guitars, 'lastGuitar': data.get('last'),
                    'nam': nam_level.nam_input() is not None,
                    'leveled': nam_level.load_history()}
        except (OSError, ValueError):
            return {'guitars': [], 'lastGuitar': None, 'nam': False, 'leveled': {}}

    def view(self):
        with self._lock:
            view = {'running': self._running, 'progress': self._progress, 'fraction': self._fraction,
                    'rows': copy.deepcopy(self._rows), 'skipped': copy.deepcopy(self._skipped),
                    'message': self._message, 'error': self._error,
                    'current': self._current(),
                    'presets': [[number, (self.session.state.get('presets') or [''])[number]]
                                for number in range(len(self.session.state.get('presets') or []))],
                    'undo': copy.deepcopy(self._undo)}
        view.update(self._inputs())
        return view

    def _emit(self):
        self.session.push({'type': 'state', 'state': copy.deepcopy(self.session.state)},
                          {'type': 'session', 'kind': 'status', 'data': self.slots.status()})

    def _update(self, **values):
        with self._lock:
            for key, value in values.items():
                setattr(self, '_' + key, value)
            if values.get('running') is not None or 'running' in values:
                self._running = values['running']
        self._emit()

    # ---- undo file ----------------------------------------------------------------------------
    def _load_undo(self):
        try:
            value = json.loads(self._undo_file.read_text(encoding='utf-8'))
            if isinstance(value, dict) and isinstance(value.get('presets'), list):
                self._undo = value
        except (OSError, ValueError):
            self._undo = None

    def _store_undo(self, value):
        self._undo = value
        try:
            self._undo_file.parent.mkdir(parents=True, exist_ok=True)
            self._undo_file.write_text(json.dumps(value, ensure_ascii=False, indent=1), encoding='utf-8')
        except OSError:
            pass

    # ---- routing and measurement -------------------------------------------------------------
    def _final_outputs(self, state=None):
        state = state or self.session.state
        blocks = {(block['dsp'], block['id']): block for block in state.get('blocks') or []}
        first = (blocks.get((0, 'outputA')) or {}).get('output')
        into_second = first in (2, 3, 4)
        second_inputs = [(blocks.get((1, name)) or {}).get('input') for name in ('inputA', 'inputB')]
        second_plays = into_second or any(value not in (None, 0) for value in second_inputs)
        outputs = []
        if isinstance(first, int) and not into_second:
            outputs.append(0)
        second_output = (blocks.get((1, 'outputA')) or {}).get('output')
        if isinstance(second_output, int) and second_plays:
            outputs.append(1)
        return outputs

    def _refuse_own_output_b(self, state):
        for dsp in (0, 1):
            word = (state.get('topology') or ['A', 'A'])[dsp]
            outputs = self._final_outputs() if dsp == 0 else []
            if dsp == 1:
                blocks = {(block['dsp'], block['id']): block for block in state.get('blocks') or []}
                first = (blocks.get((0, 'outputA')) or {}).get('output')
                plays = first in (2, 3, 4) or any((blocks.get((1, name)) or {}).get('input') not in (None, 0)
                                                  for name in ('inputA', 'inputB'))
            else:
                plays = True
            if plays and isinstance(word, str) and 'B' in word and not word.endswith('J'):
                raise LevelError('Lane B of path %d has an output of its own. Level measures and changes '
                                 'output A only, so it leaves this preset alone.' % (dsp + 1))

    def _measure_routes(self):
        """Apply USB 7/8 on every real input and USB 1/2 on the final output A of each path."""
        state = self.session.state
        self._refuse_own_output_b(state)
        outputs = self._final_outputs(state)
        if not outputs:
            raise LevelError('This preset has no final output to measure.')
        blocks = state.get('blocks') or []
        real_inputs = [(block['dsp'], block['id'], block.get('input')) for block in blocks
                       if block.get('id') in ('inputA', 'inputB') and block.get('input') not in (None, 0)]
        if not real_inputs:
            raise LevelError('This preset has no input to play the test signal into.')
        previous = self.session.blob
        for dsp, name, _route in real_inputs:
            grid = helix_blob.grid(self.session.sections, dsp)
            if name == 'inputA':
                body = grid[0].get(helix_blob.K_BODY)
                if isinstance(body, dict):
                    body[5] = USB_78
            else:
                split = grid[10].get(helix_blob.K_BODY) or {}
                lane = split.get(14)
                if isinstance(lane, dict):
                    lane[5] = USB_78
        for dsp in outputs:
            grid = helix_blob.grid(self.session.sections, dsp)
            body = grid[9].get(helix_blob.K_BODY)
            if isinstance(body, dict):
                body[6] = USB_12
        self.session._push(previous)
        self.session._refresh()
        return outputs

    def _gain(self, dsp):
        state = self.session.state
        block = next((item for item in state.get('blocks') or []
                      if item.get('dsp') == dsp and item.get('id') == 'outputA'), None)
        value = ((block or {}).get('values') or {}).get('gain')
        return value if isinstance(value, (int, float)) else None

    def _set_gain(self, dsp, value):
        """The current output A Level: an end block keeps its values under body key 7, not key 11."""
        grid = helix_blob.grid(self.session.sections, dsp)
        body = grid[9].get(helix_blob.K_BODY) or {}
        values = body.get(7) if isinstance(body, dict) else None
        listed = values.get(helix_blob.K_VALUES) if isinstance(values, dict) else None
        if not isinstance(listed, list) or len(listed) < 2:
            raise LevelError('The output block has no Level value.')
        listed[1] = value

    def _rebuild_state(self):
        """After changing the document directly, rebuild the page's blocks (and keep the picked block)."""
        selected = copy.deepcopy(self.session.state.get('selected'))
        self.session.adopt(self.session.blob)
        if isinstance(selected, dict):
            self.session.state['selected'] = selected
            self.session._sync_selected()

    def _signal(self, signal):
        data = nam_level.load_guitars()
        if signal == 'nam':
            path = nam_level.nam_input()
            if path is None:
                raise LevelError('NAM\'s input file was not found on this PC.')
            last = next((g for g in data.get('guitars') or [] if g.get('id') == data.get('last')), None)
            return path, nam_level.NAM_START, (float(last['peak']) if last and last.get('peak') is not None else None), 'NAM input file'
        guitar = next((g for g in data.get('guitars') or [] if g.get('id') == signal), None) or \
            next((g for g in data.get('guitars') or [] if g.get('id') == data.get('last')), None)
        if guitar is None:
            raise LevelError('Record your guitar first: scans use your own playing as the test signal.')
        path = Path(guitar.get('file') or '')
        if not path.is_file():
            raise LevelError('The recorded guitar file is missing. Record it again in Levels.')
        return path, 0.0, None, guitar.get('name') or 'guitar'

    # ---- scanning -----------------------------------------------------------------------------
    def scan(self, presets=None, snapshots='all', signal=None):
        if self._running:
            raise LevelError('Levels is busy; wait for it or Cancel.')
        self._cancel.clear()
        parsed = presets if isinstance(presets, list) else []
        numbers = [n for n in parsed if isinstance(n, int) and not isinstance(n, bool) and 0 <= n < 128]
        if not numbers:
            numbers = [self.session.state['preset']['number']]
        source = self._signal(signal)
        self._thread = threading.Thread(target=self._scan_work, args=(numbers, snapshots, source), daemon=True)
        self._running = 'scan'
        self._thread.start()
        return []

    def _snapshots(self, mode):
        count = len(self.session.state.get('snapshots') or [])
        if mode == 'all' or mode is None:
            return list(range(1, count + 1))
        if isinstance(mode, bool):
            return [1] if mode else list(range(1, count + 1))
        wanted = max(1, min(count, int(mode)))
        return list(range(1, wanted + 1))

    def _scan_work(self, numbers, snapshots_mode, source):
        start = copy.deepcopy(self.session.current_preset)
        start_blob = self.session.blob
        start_snapshot = self.session.state.get('snapshot', 0)
        start_undo, start_redo = list(self.session._undo_blobs), list(self.session._redo_blobs)
        original_here = self.session.state['preset'].get('number')
        meter = nam_level.Meter(source[0])
        rows, skipped = [], {}
        try:
            for number in sorted(numbers, key=lambda n: n == original_here):
                if self._cancel.is_set():
                    break
                with self.session._lock:
                    if number != self.session.state['preset'].get('number'):
                        self.session._live_preset(number)
                    state = self.session.state
                    snap_numbers = self._snapshots(snapshots_mode)
                    names = {index + 1: name for index, name in enumerate(state.get('snapshots') or [])}
                    outputs = self._measure_routes()
                    preset = state.get('preset') or {}
                    setlist = preset.get('setlist')
                for snap in snap_numbers:
                    if self._cancel.is_set():
                        break
                    self._update(progress=f'Measuring {number:03d} {preset.get("name", "")}, '
                                          f'{names.get(snap, "snapshot %d" % snap)}…',
                                 fraction=round((len(rows)) / max(1, len(numbers) * max(1, len(snap_numbers))), 3))
                    with self.session._lock:
                        self.session._live_snapshot(snap - 1)
                        time.sleep(0.35)
                        gain = next((self._gain(dsp) for dsp in outputs
                                     if self._gain(dsp) is not None), None)
                    result = meter.measure(start=source[1], seconds=2.0, peak=source[2])
                    if not result.get('ok'):
                        note = result.get('error') or 'Not measured'
                        lufs = peak = None
                    else:
                        lufs, peak = result.get('lufs'), result.get('peak')
                        note = ''
                    rows.append({'preset': number, 'name': preset.get('name', ''), 'setlist': setlist,
                                 'snapshot': snap, 'snapshots': [snap],
                                 'snapName': names.get(snap, ''), 'snapNames': [names.get(snap, '')],
                                 'lufs': lufs, 'peak': peak, 'level': gain, 'note': note,
                                 'varies': None})
                if sorted(snap_numbers, key=lambda n: n != original_here) and number == original_here:
                    pass
                if number != original_here:
                    # Its edit buffer was only a measuring copy; loading the next preset discards it.
                    pass
            if self._cancel.is_set():
                message = 'Cancelled; the presets were put back as they were. Nothing was saved.'
            else:
                message = f'Measured {len(rows)} snapshot(s). Check the levels, then Apply; nothing has been changed yet.'
        except Exception as failure:
            self.session.trace('floor live: Level scan error:\n' + traceback.format_exc())
            self._error = str(failure)
            message = 'Scan stopped: ' + str(failure)
        finally:
            meter.close()
            try:
                with self.session._lock:
                    # Put the user's own preset and its unsaved edit buffer back exactly as they were.
                    if self.session.state['preset'].get('number') != original_here:
                        self.session._live_preset(original_here)
                    if start_blob:
                        self.session.editor.set_edit_buffer(start_blob, settle=0.4)
                        self.session.adopt(start_blob)
                    self.session.current_preset = copy.deepcopy(start)
                    self.session._undo_blobs[:] = start_undo
                    self.session._redo_blobs[:] = start_redo
                    self.session._refresh()
            except Exception as error:
                self.session.trace(f'floor live: Level scan restore: {error}')
                self._error = self._error or f'Could not put the routing back: {error}'
            with self._lock:
                self._running = None
                self._rows, self._skipped = rows, skipped
                self._message, self._progress, self._fraction = message, '', None
            self._emit()

    # ---- apply / undo -------------------------------------------------------------------------
    def _gain_params(self):
        model = (self.session.catalog.get('models') or {}).get(OUTPUT_SYMBOL) or {}
        return model.get('params') or [{'id': 'pan'}, {'id': 'gain'}]

    def _gain_control(self, dsp):
        return helix_assign.controls_for(self.session.sections, dsp, 9, 2).get(1, {})

    def _snapshot_gain_place(self, dsp, snapshot_count, value):
        """Make the output A gain run on Snapshots and return (row index, whether we added it)."""
        params = self._gain_params()
        control = self._gain_control(dsp)
        source = control.get('controller', 0)
        if source not in (0, SNAPSHOTS_SOURCE):
            raise LevelError('Path %d’s output Level is on a pedal or another controller (not Snapshots).'
                             % (dsp + 1))
        added = source == 0
        if added:
            ok = helix_assign.set_controller(self.session.sections, dsp, 9, 1, params, SNAPSHOTS_SOURCE,
                                             min=GAIN_MIN, max=GAIN_MAX)
            if not ok:
                raise LevelError('Could not put path %d’s output Level on snapshots.' % (dsp + 1))
        match = next((item for item in helix_assign.parse(self.session.sections)
                      if item.get('kind') == 'param' and item.get('block') == dsp * 20 + 9
                      and item.get('param') == 1 and item.get('source') == SNAPSHOTS_SOURCE), None)
        if match is None:
            raise LevelError('The snapshots record for path %d’s output Level was not written.' % (dsp + 1))
        place = match.get('place')
        if added:
            # The row index is shared by every assignment's snapshot values.  A source-19 place is only unique
            # inside source 19; choose one that does not collide with another source's row either.
            source = self.session.sections.get(helix_assign.ASSIGNMENTS_SECTION)
            used = set()
            own = None
            if isinstance(source, list):
                for entries in source:
                    for item in entries or []:
                        if not isinstance(item, dict) or not isinstance(item.get(0), int):
                            continue
                        if isinstance(item.get(1), dict) and item.get(1) is match.get('entry'):
                            own = item
                        else:
                            used.add(item.get(0))
            for index in range(snapshot_count):
                entry = helix_blob._snapshot_entry(self.session.sections, index) or {}
                for row in entry.get(helix_blob.SNAPSHOT_VALUES) or []:
                    if isinstance(row, list) and isinstance(row[1], int):
                        used.add(row[1])
            if place in used:
                place = max(used) + 1
                if own is not None:
                    own[0] = place
        if not isinstance(place, int) or isinstance(place, bool) or place < 0:
            raise LevelError('The output Level has no snapshot row yet.')
        # Every snapshot needs a value row for the new record; start them at the current output Level.
        for index in range(snapshot_count):
            rows = (helix_blob._snapshot_entry(self.session.sections, index) or {}).get(helix_blob.SNAPSHOT_VALUES)
            if not isinstance(rows, list):
                rows = []
                helix_blob._snapshot_entry(self.session.sections, index)[helix_blob.SNAPSHOT_VALUES] = rows
            if not any(isinstance(row, list) and len(row) >= 3 and row[1] == place for row in rows):
                rows.append([False, place, value])
        return place, added

    def _gain_rows(self, dsp, place, snapshot_count, current):
        rows = []
        for index in range(snapshot_count):
            values = helix_blob.snapshot_values(self.session.sections, index)
            value = values.get(place, current)
            rows.append(value if isinstance(value, (int, float)) else current)
        return rows

    def apply(self, changes, target=None):
        if self._running:
            raise LevelError('Levels is busy; wait for it or Cancel.')
        if not isinstance(changes, dict) or not changes:
            raise LevelError('Nothing to apply.')
        self._cancel.clear()
        self._thread = threading.Thread(target=self._apply_work, args=(changes,), daemon=True)
        self._running = 'apply'
        self._thread.start()
        return []

    def _apply_work(self, changes):
        original_preset = self.session.state['preset'].get('number')
        original_setlist = self.session.state['preset'].get('setlist')
        original_snapshot = self.session.state.get('snapshot', 0)
        original_blob = self.session.blob
        undo_presets = []
        saved = len(changes) > 1
        message = ''
        try:
            for number_raw, trims in changes.items():
                if self._cancel.is_set():
                    break
                try:
                    number = int(number_raw)
                except (TypeError, ValueError):
                    continue
                trims = {int(key): float(value) for key, value in (trims or {}).items()
                         if isinstance(value, (int, float)) and math.isfinite(value)}
                if not trims:
                    continue
                with self.session._lock:
                    if self.session.state['preset'].get('number') != number:
                        self.session._live_preset(number)
                    if self.session.state['preset'].get('setlist') != original_setlist:
                        raise LevelError('A different setlist is loaded now; nothing more was changed.')
                    state = self.session.state
                    if self._final_outputs(state) == []:
                        raise LevelError('This preset has no final output to level.')
                    self._refuse_own_output_b(state)
                    previous = self.session.blob
                    snapshot_count = len(state.get('snapshots') or []) or 1
                    current_snapshot = state.get('snapshot', 0)
                    record = {'preset': {'setlist': state['preset'].get('setlist'),
                                         'preset': state['preset'].get('number'),
                                         'name': state['preset'].get('name', '')},
                              'saved': saved, 'outputs': {}}
                    for dsp in self._final_outputs(state):
                        current = self._gain(dsp)
                        if not isinstance(current, (int, float)):
                            raise LevelError('Could not read the output level of path %d.' % (dsp + 1))
                        place, added = self._snapshot_gain_place(dsp, snapshot_count, current)
                        old = self._gain_rows(dsp, place, snapshot_count, current)
                        record['outputs'][str(dsp)] = {'place': place, 'added': added, 'old': old,
                                                      'current': current}
                        for snapshot in range(1, snapshot_count + 1):
                            if snapshot not in trims:
                                continue
                            change = trims[snapshot]
                            if abs(change) > 12:
                                continue
                            value = max(GAIN_MIN, min(GAIN_MAX, round((old[snapshot - 1] + change) * 10) / 10))
                            helix_blob.set_snapshot_value(self.session.sections, snapshot - 1, place, value)
                            if snapshot - 1 == current_snapshot:
                                self._set_gain(dsp, value)
                    self.session._push(previous)
                    self._rebuild_state()
                    if saved:
                        answer = self.session._live_save({'confirm': True})
                        refused = next((message.get('text') for message in answer
                                        if message.get('type') == 'notice'), None)
                        if refused:
                            raise LevelError(refused)
                    undo_presets.append(record)
                    with self._lock:
                        for row in self._rows:
                            if row.get('preset') != number:
                                continue
                            change = trims.get(row.get('snapshot'))
                            if change is None or row.get('lufs') is None:
                                continue
                            row['lufs'] = round(row['lufs'] + change, 2)
                            if row.get('peak') is not None:
                                row['peak'] = round(row['peak'] + change, 2)
                            if row.get('level') is not None:
                                row['level'] = round(row['level'] + change, 1)
                            row['applied'] = round((row.get('applied') or 0) + change, 1) or None
                    self._update(progress=f'Applied to {number:03d} {state["preset"].get("name", "")}.')
                self._store_undo({'saved': saved, 'presets': undo_presets,
                                  'when': datetime.now().isoformat(timespec='seconds')})
            message = 'Applied the output levels.' + (' The changed presets were saved.' if saved else '')
        except Exception as failure:
            self.session.trace('floor live: Level apply error:\n' + traceback.format_exc())
            self._error = str(failure)
            message = 'Apply stopped: ' + str(failure)
        finally:
            try:
                with self.session._lock:
                    if self.session.state['preset'].get('number') != original_preset \
                            or self.session.state['preset'].get('setlist') != original_setlist:
                        self.session._live_preset(original_preset)
                    if original_blob and not saved:
                        # A single-preset Apply changes the edit buffer only; return the view to the user's preset.
                        self.session._live_snapshot(original_snapshot)
                    self.session._refresh()
            except Exception as error:
                self.session.trace(f'floor live: Level apply restore: {error}')
            with self._lock:
                self._running = None
                self._message, self._progress, self._fraction = message, '', None
            self._emit()

    def undo_last(self):
        if self._running:
            raise LevelError('Levels is busy; wait for it or Cancel.')
        if not self._undo or not self._undo.get('presets'):
            raise LevelError('Nothing to undo.')
        self._cancel.clear()
        self._thread = threading.Thread(target=self._undo_work, daemon=True)
        self._running = 'undo'
        self._thread.start()
        return []

    def _undo_work(self):
        undo = copy.deepcopy(self._undo)
        message = ''
        try:
            for record in undo.get('presets') or []:
                if self._cancel.is_set():
                    break
                preset = record.get('preset') or {}
                number = preset.get('preset')
                if self.session.state['preset'].get('setlist') != preset.get('setlist'):
                    raise LevelError('A different setlist is loaded now; nothing more was changed.')
                with self.session._lock:
                    if self.session.state['preset'].get('number') != number:
                        self.session._live_preset(number)
                    previous = self.session.blob
                    snapshot_count = len(self.session.state.get('snapshots') or []) or 1
                    for dsp_text, output in (record.get('outputs') or {}).items():
                        dsp = int(dsp_text)
                        place = output.get('place')
                        old = output.get('old') or []
                        for snapshot in range(1, snapshot_count + 1):
                            if snapshot - 1 >= len(old):
                                continue
                            helix_blob.set_snapshot_value(self.session.sections, snapshot - 1, place,
                                                          old[snapshot - 1])
                        if output.get('added'):
                            helix_assign.set_controller(self.session.sections, dsp, 9, 1,
                                                       self._gain_params(), 0)
                        if old:
                            current = self.session.state.get('snapshot', 0)
                            self._set_gain(dsp, old[current] if current < len(old) else old[0])
                    self.session._push(previous)
                    self._rebuild_state()
                    if undo.get('saved'):
                        answer = self.session._live_save({'confirm': True})
                        refused = next((message.get('text') for message in answer
                                        if message.get('type') == 'notice'), None)
                        if refused:
                            raise LevelError(refused)
                    with self._lock:
                        for row in self._rows:
                            if row.get('preset') != number or not row.get('applied'):
                                continue
                            back = row['applied']
                            if row.get('lufs') is not None:
                                row['lufs'] = round(row['lufs'] - back, 2)
                            if row.get('peak') is not None:
                                row['peak'] = round(row['peak'] - back, 2)
                            if row.get('level') is not None:
                                row['level'] = round(row['level'] - back, 1)
                            row.pop('applied', None)
                    self._update(progress=f'Undid {number:03d}.')
            self._store_undo(None)
            message = 'Put the old output levels back.'
        except Exception as failure:
            self._error = str(failure)
            message = 'Undo stopped: ' + str(failure)
        finally:
            with self._lock:
                self._running = None
                self._message, self._progress, self._fraction = message, '', None
            self._emit()

    # ---- recording the test guitar ------------------------------------------------------------
    def record(self, name=''):
        if self._running:
            raise LevelError('Levels is busy; wait for it or Cancel.')
        self._cancel.clear()
        self._thread = threading.Thread(target=self._record_work, args=(name,), daemon=True)
        self._running = 'guitar'
        self._thread.start()
        return []

    def _record_work(self, name):
        meter = nam_level.Meter(None)
        try:
            data = nam_level.load_guitars()
            name = nam_level.guitar_name(name, data)
            same = next((item for item in data.get('guitars') or [] if item.get('name', '').lower() == name.lower()), None)
            ident = same['id'] if same else 'g' + uuid4().hex[:10]
            take = Path(nam_level.GUITAR_FILE).parent / 'level-guitars' / f'{ident}-{uuid4().hex[:6]}.wav'
            take.parent.mkdir(parents=True, exist_ok=True)
            ready = meter.ready()
            if not ready.get('ok'):
                raise LevelError(ready.get('error') or 'The Floor’s audio is not available.')
            for count in range(3, 0, -1):
                if self._cancel.is_set():
                    return
                self._update(progress=f'Get ready to play… {count}', fraction=0.0)
                time.sleep(1.0)
            self._update(progress='Recording: play now… 10 s left', fraction=0.1)
            result = meter.guitar_level(10.0, keep=take)
            if not result.get('ok'):
                raise LevelError(result.get('error') or 'Nothing came in.')
            guitar = {'id': ident, 'name': name, 'peak': float(result['peak']),
                      'when': datetime.now().isoformat(timespec='seconds'), 'file': str(take)}
            if same and Path(str(same.get('file') or '')) != take:
                try:
                    Path(str(same.get('file') or '')).unlink(missing_ok=True)
                except OSError:
                    pass
            data['guitars'] = [item for item in data.get('guitars') or [] if item.get('id') != ident] + [guitar]
            data['last'] = ident
            nam_level.save_guitars(data)
            self._message = f'Recorded “{name}”. It stays on this PC.'
        except Exception as failure:
            self._error = str(failure)
            self._message = 'Recording stopped: ' + str(failure)
        finally:
            meter.close()
            with self._lock:
                self._running = None
                self._progress, self._fraction = '', None
            self._emit()

    def remove_guitar(self, ident):
        try:
            data = nam_level.load_guitars()
            found = next((item for item in data.get('guitars') or [] if item.get('id') == ident), None)
            if found:
                try:
                    Path(str(found.get('file') or '')).unlink(missing_ok=True)
                except OSError:
                    pass
                data['guitars'] = [item for item in data.get('guitars') or [] if item.get('id') != ident]
                if data.get('last') == ident:
                    data['last'] = data['guitars'][-1]['id'] if data['guitars'] else None
                nam_level.save_guitars(data)
            self._message = 'Deleted the guitar recording.'
        except (OSError, ValueError) as error:
            self._error = str(error)
        return []

    def cancel(self):
        self._cancel.set()
        return []

    def close(self):
        self._cancel.set()
        return []

    # ---- page actions -------------------------------------------------------------------------
    def handle(self, doing, arg):
        try:
            if doing == 'levelScan':
                value = json.loads(arg) if isinstance(arg, str) else (arg or {})
                self.scan(value.get('presets'), value.get('snapshots', 'all'), value.get('signal'))
            elif doing == 'levelApply':
                value = json.loads(arg) if isinstance(arg, str) else (arg or {})
                self.apply(value.get('changes'), value.get('target'))
            elif doing == 'levelUndo':
                self.undo_last()
            elif doing == 'levelGuitar':
                self.record(str(arg or ''))
            elif doing == 'levelGuitarRemove':
                self.remove_guitar(arg)
            elif doing == 'levelCancel':
                self.cancel()
        except (ValueError, LevelError) as error:
            self._error = str(error)
            self._message = str(error)
            self._emit()
        self._emit()
        return []
