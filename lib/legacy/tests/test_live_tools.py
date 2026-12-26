"""Live Workbench tool wiring: IR slots, assignments, Levels and the library."""
import json
import struct

import pytest

import floor_inventory
import floor_live
import helix_assign
import helix_blob
import ir_wav
import live_levels
import nam_library
import nam_level

from test_floor_live import FakeEditor, catalog, edit_buffer, resources


def nam_samples(weights=0x3FE9E000):
    """The first five words of an A2 Lite profile, padded to the 2048 samples of a User IR."""
    head = struct.pack('<5I', 0x3F000000, 0xBF000000, 0x40400000, 0x3F800000, weights)
    return list(struct.unpack('<2048f', head + b'\0' * (8192 - len(head))))


class FakeIrEditor(FakeEditor):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.irs = {}                  # zero-based slot -> (name, samples)

    def ir_slots(self):
        return sorted((slot, pair[0]) for slot, pair in self.irs.items())

    def read_ir(self, slot):
        return self.irs.get(slot)

    def upload_ir(self, slot, name, samples):
        self.irs[slot] = (name, list(samples))

    def clear_ir(self, slot):
        self.irs.pop(slot, None)


def nam_catalog():
    data = catalog()
    data['nam'] = ['HD2_AmpNAMLite']
    data['models']['HD2_AmpNAMLite'] = dict(data['models']['HD2_AmpTest'], name='NAM A2 Lite')
    return data


def seed_wav(library, samples, name='Plexi'):
    raw = ir_wav.wav_from_samples(samples)
    found = floor_inventory.inspect_payload(raw)
    identity = found['contentId']
    library.folder.mkdir(parents=True, exist_ok=True)
    (library.folder / f'{identity}.wav').write_bytes(raw)
    catalog_path = library.folder / 'catalog.json'
    entries = json.loads(catalog_path.read_text()) if catalog_path.exists() else {}
    entries[identity] = {'name': name, 'irName': name, 'gear': 'amp', 'added': '2026-12-25',
                         'format': '.wav'}
    catalog_path.write_text(json.dumps(entries))
    return identity, raw


def make_live(tmp_path, blob=None, editor=None):
    editor = editor or FakeIrEditor(blob=blob)
    return floor_live.LiveSession(nam_catalog(), resources(tmp_path), editor=editor), editor


def test_live_slots_sync_install_preview_and_restore(tmp_path):
    live, editor = make_live(tmp_path)
    samples = nam_samples()
    identity, _raw = seed_wav(live.library_backend.library, samples)
    editor.irs[0] = ('Plexi', samples)

    opened = live.handle({'name': 'levels', 'value': {'do': 'open', 'page': 'library'}})
    assert any(message.get('type') == 'session' for message in opened)
    state = live.state
    assert state['captures'] and state['captures'][0]['slot'] == 1 and state['captures'][0]['id'] == identity
    assert live.library_backend.library.entries()[identity]['irSlots'] == [1]

    live.handle({'name': 'select', 'value': {'dsp': 0, 'id': 'block0'}})
    loaded = live.handle({'name': 'levels', 'value': {'do': 'load', 'arg': identity}})
    assert loaded[0]['type'] == 'state'
    block = next(item for item in live.state['blocks'] if item['id'] == 'block0')
    assert block['model'] == 'HD2_AmpNAMLite' and block['slot'] == 2
    assert editor.irs[1][0] == 'Plexi' and editor.irs[1][1] == samples

    picked = live.handle({'name': 'levels', 'value': {'do': 'pick', 'arg': identity}})
    assert picked[0]['type'] == 'state'
    block = next(item for item in live.state['blocks'] if item['id'] == 'block0')
    assert block['slot'] == 128
    assert 127 in editor.irs

    ended = live.handle({'name': 'levels', 'value': {'do': 'end'}})
    assert any(message.get('type') == 'state' for message in ended)
    block = next(item for item in live.state['blocks'] if item['id'] == 'block0')
    assert block['slot'] == 2 and 127 not in editor.irs


def test_live_assignments_are_read_and_written(tmp_path):
    magic, sections = helix_blob.decode(edit_buffer())
    assert helix_assign.set_controller(sections, 0, 1, 0, 2, 19, min=0.0, max=1.0)
    assert helix_assign.set_bypass_footswitch(sections, 1, 1, True)
    blob = helix_blob.encode(magic, sections)
    live, editor = make_live(tmp_path, blob=blob)
    block = live.state['assign']
    assert block['controls']['Drive']['controller'] == 19
    assert block['footswitch']['index'] == 1
    assert block['snapshots'][1]['values']['Drive'] == pytest.approx(0.8)

    live.handle({'name': 'assign', 'value': {'dsp': 0, 'id': 'block0', 'field': 'controller',
                                              'key': 'Drive', 'value': 0}})
    assert live.state['assign']['controls']['Drive']['controller'] == 0
    live.handle({'name': 'assign', 'value': {'dsp': 0, 'id': 'block0', 'field': 'fsIndex', 'value': 2}})
    assert live.state['assign']['footswitch']['index'] == 2
    live.handle({'name': 'assign', 'value': {'dsp': 0, 'id': 'block0', 'field': 'fsCc', 'value': 7}})
    assert live.state['assign']['footswitch']['index'] == 2
    assert live.state['assign']['footswitch']['cc'] == 7


def test_levels_scan_apply_and_undo(tmp_path, monkeypatch):
    live, editor = make_live(tmp_path)
    sample = tmp_path / 'di.wav'
    sample.write_bytes(b'RIFF....WAVEformat not used by the fake meter')
    monkeypatch.setattr(nam_level, 'nam_input', lambda *a, **k: sample)

    class FakeMeter:
        def __init__(self, di):
            self.di = di
            self.closed = False

        def measure(self, **kwargs):
            return {'ok': True, 'lufs': -18.0, 'peak': -6.0}

        def close(self):
            self.closed = True

    monkeypatch.setattr(nam_level, 'Meter', FakeMeter)
    import live_levels as module
    monkeypatch.setattr(module.nam_level, 'Meter', FakeMeter)

    live.handle({'name': 'levels', 'value': {'do': 'open', 'page': 'level'}})
    live.levels.handle('levelScan', json.dumps({'presets': [0], 'snapshots': 1, 'signal': 'nam'}))
    live.levels._thread.join(10)
    assert live.levels._running is None
    assert live.levels._error is None
    assert live.levels._rows and live.levels._rows[0]['lufs'] == pytest.approx(-18.0)
    # The scan puts the original routing back.
    assert [(b['id'], b.get('output')) for b in live.state['blocks'] if b['id'] == 'outputA'][0] == ('outputA', 1)

    live.levels.handle('levelApply', json.dumps({'changes': {'0': {'1': 2.0}}, 'target': {'value': -16.0}}))
    live.levels._thread.join(10)
    assert live.levels._running is None and live.levels._error is None
    block = next(item for item in live.state['blocks'] if item['id'] == 'outputA' and item['dsp'] == 0)
    assert block['values']['gain'] == pytest.approx(2.0)
    assert live.levels._undo and live.levels._undo['presets']

    live.levels.handle('levelUndo', None)
    live.levels._thread.join(10)
    assert live.levels._running is None and live.levels._error is None
    block = next(item for item in live.state['blocks'] if item['id'] == 'outputA' and item['dsp'] == 0)
    assert block['values']['gain'] == pytest.approx(0.0)
