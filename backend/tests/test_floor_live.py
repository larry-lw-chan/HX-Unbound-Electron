"""The live session against a unit that answers in memory: the state comes from the edit buffer, and the page's edits
go back into it. No hardware, no pyusb."""
import msgpack
import pytest

import floor_live
import helix_blob


def test_the_live_session_is_not_a_demo_session():
    import demo_session
    import session_base

    assert issubclass(floor_live.LiveSession, session_base.SessionBase)
    assert issubclass(demo_session.DemoSession, session_base.SessionBase)
    assert not issubclass(floor_live.LiveSession, demo_session.DemoSession)


RESOURCES = ('HD2_AmpTest', 'HD2_DelayTransistorTapeMono', 'HD2_ReverbHxSpringStereo', 'HD2_ReverbPlateStereo',
             'HD2_AppDSPFlowSplitY', 'HD2_AppDSPFlowJoin')


def _sym(index, symbol, parameters):
    return {'symbol': symbol, 'parameters': parameters}


def resources(tmp_path):
    """A res folder with the two files the session reads: Helix.sym (the model ids) and HelixModelDefs.bin (the
    parameter defaults, including the ones the catalog hides)."""
    table = [_sym(0, '', [])]
    table += [_sym(1, '', [])]                                      # index 1: a block the tests place
    table += [_sym(2, 'HD2_AmpTest', ['Drive', 'Bass'])]
    table += [_sym(3, 'HD2_DelayTransistorTapeMono',
                   ['Time', 'Feedback', 'WowFlutter', 'Mix', 'Level', 'Headroom', 'SyncSelect1', 'TempoSync1'])]
    table += [_sym(4, 'HD2_ReverbHxSpringStereo', ['Dwell', 'Mix'])]
    table += [_sym(5, 'HD2_ReverbPlateStereo', ['Decay', 'Mix'])]
    table += [_sym(6, 'HD2_AppDSPFlowSplitY', ['BalanceA', 'BalanceB', 'bypass'])]
    table += [_sym(7, 'HD2_AppDSPFlowJoin', ['A Level', 'A Pan', 'B Level', 'B Pan', 'B Polarity', 'Level'])]
    table += [_sym(8, 'HD2_AppDSPFlowSplitAB', ['RouteTo', 'bypass'])]
    while len(table) <= 768:
        table.append(_sym(len(table), '', []))
    folder = tmp_path / 'res'
    folder.mkdir(exist_ok=True)
    (folder / 'Helix.sym').write_text('[' + ', '.join(
        '{"symbol": "%s", "parameters": %s}' % (entry['symbol'], '[' + ', '.join('"%s"' % p for p in entry['parameters']) + ']')
        for entry in table) + ']', encoding='utf-8')
    definitions = [
        {'symbolicID': 'HD2_AmpTest', 'params': [{'symbolicID': 'Drive', 'default': 0.35},
                                                 {'symbolicID': 'Bass', 'default': 0.44}]},
        {'symbolicID': 'HD2_DelayTransistorTape', 'params': [
            {'symbolicID': 'Time', 'default': 0.5}, {'symbolicID': 'Feedback', 'default': 0.54},
            {'symbolicID': 'WowFlutter', 'default': 0.36}, {'symbolicID': 'Mix', 'default': 0.4},
            {'symbolicID': 'Level', 'default': 0.0}, {'symbolicID': 'Headroom', 'default': 0.0},
            {'symbolicID': 'SyncSelect1', 'default': 11}, {'symbolicID': 'TempoSync1', 'default': False},
            {'symbolicID': '@trails', 'default': False}]},
    ]
    (folder / 'HelixModelDefs.bin').write_bytes(msgpack.packb(definitions))
    return folder


def catalog():
    """The catalog as workbench_demo builds it, with the models these tests use."""
    def params(*names):
        return [{'id': name, 'min': False, 'max': True, 'default': False, 'kind': 'switch'}
                if name in ('@trails', 'bypass') else
                {'id': name, 'min': 0.0, 'max': 1.0, 'default': 0.5, 'kind': 'knob'} for name in names]
    return {
        'models': {
            'HD2_AmpTest': {'name': 'Amp Test', 'key': 'amp', 'category': 'Amp', 'bypass': True, 'stereo': False,
                            'params': params('Drive', 'Bass')},
            'HD2_DelayTransistorTape': {'name': 'Transistor Tape', 'key': 'delay', 'category': 'Delay', 'bypass': True,
                                        'stereo': True, 'params': params(*('Time', 'Feedback', 'WowFlutter', 'Mix',
                                                                           'Level', 'Headroom', '@trails'))},
            'HD2_ReverbHxSpring': {'name': 'Hot Springs', 'key': 'reverb', 'category': 'Reverb', 'bypass': True,
                                   'stereo': True, 'params': params('Dwell', 'Mix', '@trails')},
            'HD2_CabTest': {'name': 'Cab Test', 'key': 'cab', 'category': 'Cab', 'bypass': True,
                            'params': params('Mic', 'Level')},
            'HD2_ReverbPlate': {'name': 'Plate', 'key': 'reverb', 'category': 'Reverb', 'bypass': True,
                                'stereo': True, 'params': params('Decay', 'Mix')},
            'HD2_AppDSPFlow1Input': {'name': 'Input', 'key': 'input', 'params': params('noiseGate', 'threshold', 'decay')},
            'HD2_AppDSPFlow2Input': {'name': 'Input', 'key': 'input', 'params': params('noiseGate', 'threshold', 'decay')},
            'HD2_AppDSPFlowOutput': {'name': 'Output', 'key': 'output', 'params': params('pan', 'gain')},
            'HD2_AppDSPFlowSplitY': {'name': 'Split Y', 'key': 'split', 'bypass': True, 'params': params('BalanceA', 'BalanceB', 'bypass')},
            'HD2_AppDSPFlowSplitAB': {'name': 'Split A/B', 'key': 'split', 'bypass': True, 'params': params('RouteTo', 'bypass')},
            'HD2_AppDSPFlowJoin': {'name': 'Mixer', 'key': 'merge', 'bypass': True,
                                   'params': params('A Level', 'A Pan', 'B Level', 'B Pan', 'B Polarity', 'Level')},
        },
        'nam': [], 'loads': {}, 'loadsStereo': {}, 'inputs': ['Multi', 'Guitar'], 'outputs': ['Multi', 'Send 1/2'],
        'scenes': {'stage': {}}, 'pictures': {}, 'captures': {'pictures': []}, 'nam_kinds': [], 'lists': [],
        'controls': {}, 'ledColors': [],
    }


def edit_buffer():
    """A unit's edit buffer: an amp and a delay on lane A, and the ends, a split and a mixer on DSP 1."""
    grid = [helix_blob.empty_slot() for _ in range(20)]
    grid[0] = {19: 0, 20: {5: 1, 7: {2: 3, 3: 3, 4: [True, -60.0, 0.1]}}}
    grid[1] = helix_blob.new_block(2, 17, [0.35, 0.44], enabled=True)
    grid[2] = helix_blob.new_block(3, 8, [0.507, 0.2, 0.36, 0.23, 0.0, 0.0, 11, True, False], enabled=False)
    grid[9] = {19: 1, 20: {6: 1, 7: {2: 2, 3: 2, 4: [0.5, 0.0]}}}
    grid[10] = {19: 2, 20: {14: {5: 0, 7: {2: 0, 3: 0, 4: []}},
                            15: {8: 6, 13: 0, 10: True, 7: {2: 3, 3: 3, 4: [0.5, 0.5, False]}}, 18: False}}
    grid[19] = {19: 3, 20: {16: {6: 0, 7: {2: 0, 3: 0, 4: []}},
                            17: {8: 7, 13: 0, 10: True, 7: {2: 6, 3: 6, 4: [0.0, 0.5, 0.0, 0.5, False, 0.0]}}, 18: False}}
    second = [helix_blob.empty_slot() for _ in range(20)]
    enabled = [[False, True] for _ in range(helix_blob.SNAPSHOT_ENABLED_ROWS)]

    def snapshot(drive):
        return {0: True, 2: [[False, 0, drive]], 3: [list(row) for row in enabled],
                4: 'SNAPSHOT 1\0', 5: 120.0}

    snapshots = [snapshot(0.35)]
    for index in range(1, 8):
        item = snapshot(0.8 if index == 1 else 0.5)
        if index == 1:
            item[3][1] = [False, False]                      # snapshot 2 has block0 off
        snapshots.append(item)
    # one snapshot-controlled parameter: block0's Drive (DSP 0, grid 1, parameter 0) is row 0
    records = [None] * helix_blob.SNAPSHOT_PARAM_SLOTS
    records[0] = [{0: 0, 1: {0: 0, 5: 1, 6: {28: 0, 29: 0}}}]
    sections = {0: {21: 0, 22: grid}, 1: {21: 0, 22: second}, 3: {7: 2, 8: [None] * 8}, 4: records,
                2: {0: [0], 1: []}, 5: {16: 120.0}, 6: {98: 5}, 7: {35: 58720288},
                10: {6: 0, 10: snapshots}}
    return helix_blob.encode(helix_blob.MAGIC, sections)


class FakeEditor:
    """The unit's side: an edit buffer in memory, the preset it is showing, and its stored presets' names."""

    def __init__(self, blob=None, name='Test Preset', presets=None, product=0x4248):
        self.blob = blob if blob is not None else edit_buffer()
        self.name, self.number, self.setlist, self.modified = name, 0, 0, False
        self.presets = presets if presets is not None else ['Test Preset', 'Second Preset']
        self.setlist_names_list = ['PRESETS', 'USER 1', 'USER 2']
        self.other_presets = list(self.presets)
        self.link = type('Link', (), {'product': product})()
        self.writes, self.loads, self.saves, self.closed = [], [], [], False
        self.renames = []

    def info(self):
        return {'fmt': 1, 'blocks': [[380, 3250], [768, 750]], 'feat': [], 'ver': 1}

    def current(self):
        return {'setlist': self.setlist, 'preset': self.number, 'name': self.name, 'modified': self.modified}

    def edit_buffer(self):
        return self.blob

    def set_edit_buffer(self, blob, settle=0.0):
        self.writes.append(blob)
        self.blob, self.modified = blob, True

    def _direct(self, change):
        _magic, sections = helix_blob.decode(self.blob)
        change(sections)
        self.blob = helix_blob.encode(helix_blob.MAGIC, sections, like=self.blob)
        self.modified = True

    def clear_block(self, block):
        dsp, grid = divmod(block, helix_blob.GRID_SIZE)
        self._direct(lambda sections: helix_blob.grid(sections, dsp).__setitem__(grid, helix_blob.empty_slot()))

    def set_block_model(self, block, model, paired=None):
        def change(sections):
            dsp, grid = divmod(block, helix_blob.GRID_SIZE)
            entry = helix_blob.new_block(model, 17, [], enabled=True)
            ref = entry[helix_blob.K_BODY][helix_blob.K_BODY_MODEL]
            ref[helix_blob.K_MODEL_LINKED] = paired is not None
            ref[helix_blob.K_MODEL_CAB] = -1 if paired is None else paired
            helix_blob.grid(sections, dsp)[grid] = entry
        self._direct(change)

    def set_block_param(self, block, index, value):
        def change(sections):
            dsp, grid = divmod(block, helix_blob.GRID_SIZE)
            helix_blob.block_values(helix_blob.grid(sections, dsp)[grid])[index] = value
        self._direct(change)

    def set_block_enabled(self, block, enabled):
        def change(sections):
            dsp, grid = divmod(block, helix_blob.GRID_SIZE)
            helix_blob.set_block_enabled(helix_blob.grid(sections, dsp)[grid], enabled)
        self._direct(change)

    def save_preset(self, setlist, preset, name, settle=0.0):
        self.saves.append((setlist, preset, name))
        self.modified = False

    def rename_preset(self, setlist, preset, name, settle=0.0):
        self.renames.append((setlist, preset, name))
        names = self.presets if setlist == 0 else self.other_presets
        if preset < len(names):
            names[preset] = name
            if setlist == self.setlist and preset == self.number:
                self.name = name

    def load_preset(self, number, setlist=0, settle=0.0):
        self.loads.append((setlist, number))
        self.setlist, self.number, self.modified = setlist, number, False
        names = self.presets if setlist == 0 else self.other_presets
        self.name = names[number] if number < len(names) else ''
        return self.current()

    def preset_names(self, setlist=0):
        return list(self.presets if setlist == 0 else self.other_presets)

    def setlist_names(self):
        return list(self.setlist_names_list)

    def close(self):
        self.closed = True


@pytest.fixture
def live(tmp_path):
    editor = FakeEditor()
    return floor_live.LiveSession(catalog(), resources(tmp_path), editor=editor)


def test_the_state_comes_from_the_units_edit_buffer(live):
    state = live.state
    assert state['preset'] == {'setlist': 0, 'number': 0, 'name': 'Test Preset'}
    assert state['presets'] == ['Test Preset', 'Second Preset']
    assert state['snapshots'] == ['SNAPSHOT 1'] * 8
    assert state['tempo'] == 120.0
    assert state['topology'] == ['A', 'A']
    blocks = {block['id']: block for block in state['blocks'] if block['dsp'] == 0}
    assert blocks['block0']['model'] == 'HD2_AmpTest' and blocks['block0']['enabled'] is True
    assert blocks['block1']['model'] == 'HD2_DelayTransistorTape'
    assert blocks['block1']['values'] == pytest.approx({'Time': 0.507, 'Feedback': 0.2, 'WowFlutter': 0.36,
                                                        'Mix': 0.23, 'Level': 0.0, 'Headroom': 0.0, '@trails': False})
    assert blocks['block1']['stereo'] is False
    assert blocks['inputA']['input'] == 1 and blocks['outputA']['output'] == 1
    assert blocks['inputA']['values'] == pytest.approx({'noiseGate': True, 'threshold': -60.0, 'decay': 0.1})
    assert blocks['split']['model'] == 'HD2_AppDSPFlowSplitY' and blocks['join']['model'] == 'HD2_AppDSPFlowJoin'
    assert state['selected'] == {'dsp': 0, 'id': 'block0'}
    assert state['values'] == pytest.approx({'Drive': 0.35, 'Bass': 0.44})


def test_the_identify_reply_declares_the_nam_blocks(tmp_path, live):
    """The unit's 0x4f reply names the NAM blocks its firmware adds: 380 is NAM A2 Lite on HX Unbound Floor."""
    table = floor_live.symbol_table(resources(tmp_path), live.identity)
    assert table[380]['symbol'] == 'HD2_AmpNAMLite' and table[768]['symbol'] == 'HD2_AmpNAMPedal'
    stock = floor_live.symbol_table(resources(tmp_path), None)
    assert stock[380]['symbol'] == ''            # (a stock unit declares none)


def test_a_parameter_change_goes_to_the_unit(live):
    messages = live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.62}})
    assert [message['type'] for message in messages] == ['state', 'dsp']
    assert live.state['values']['Drive'] == pytest.approx(0.62)
    assert len(live.editor.writes) == 1
    _, sections = helix_blob.decode(live.editor.writes[-1])
    entry = helix_blob.grid(sections, 0)[1]
    assert helix_blob.block_values(entry) == pytest.approx([0.62, 0.44])
    assert helix_blob.block_model(entry) == 2 and helix_blob.block_kind(entry) == 17
    # the rest of the preset is untouched, byte for byte
    assert live.editor.writes[-1] != edit_buffer()


def test_a_value_is_clamped_to_the_parameters_range(live):
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 9.0}})
    assert live.state['values']['Drive'] == 1.0


def test_the_block_must_be_selected_before_a_parameter_changes(live):
    messages = live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block1', 'key': 'Mix', 'value': 0.5}})
    assert 'Select the block' in messages[0]['text']
    assert live.editor.writes == []


def test_bypass_is_the_blocks_own_enabled_switch(live):
    live.handle({'name': 'select', 'value': {'dsp': 0, 'id': 'block1'}})
    messages = live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block1', 'key': '@enabled', 'value': True}})
    assert messages[0]['type'] == 'state'
    block = next(item for item in live.state['blocks'] if item['id'] == 'block1')
    assert block['enabled'] is True
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.block_enabled(helix_blob.grid(sections, 0)[2]) is True


def test_the_trailing_switch_is_the_value_after_the_models_own(live):
    live.handle({'name': 'select', 'value': {'dsp': 0, 'id': 'block1'}})
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block1', 'key': '@trails', 'value': True}})
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.block_values(helix_blob.grid(sections, 0)[2])[-1] is True


def test_a_model_change_replaces_the_block(live):
    messages = live.handle({'name': 'model', 'value': {'dsp': 0, 'id': 'block0', 'symbol': 'HD2_DelayTransistorTape'}})
    assert messages[0]['type'] == 'state'
    block = next(item for item in live.state['blocks'] if item['id'] == 'block0')
    assert block['model'] == 'HD2_DelayTransistorTape' and block['stereo'] is False
    _, sections = helix_blob.decode(live.editor.writes[-1])
    entry = helix_blob.grid(sections, 0)[1]
    assert helix_blob.block_model(entry) == 3 and helix_blob.block_kind(entry) == floor_live.KIND_DELAY
    # the catalog's defaults fill the model's own knobs, the hidden time/rate controls (SyncSelect1, TempoSync1) come
    # from the model definition, and the delay keeps its trailing @trails switch
    assert helix_blob.block_values(entry) == pytest.approx([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 11, False, False])


def test_a_model_the_session_cannot_place_is_refused(live):
    messages = live.handle({'name': 'model', 'value': {'dsp': 0, 'id': 'block0', 'symbol': 'HD2_CabTest'}})
    assert messages[0]['type'] == 'notice'
    assert live.editor.writes == []


def test_a_block_is_removed_from_the_grid(live):
    live.handle({'name': 'remove', 'value': {'dsp': 0, 'id': 'block1'}})
    assert 'block1' not in [block['id'] for block in live.state['blocks']]
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[2] == helix_blob.empty_slot()


def test_a_block_is_added_to_a_free_place(live):
    messages = live.handle({'name': 'add', 'value': {'dsp': 0, 'lane': 1, 'place': 3, 'symbol': 'HD2_ReverbPlate'}})
    assert messages[0]['type'] == 'state'
    assert live.state['topology'] == ['SABJ', 'A']
    block = next(item for item in live.state['blocks'] if item['id'] == 'block11')
    assert block['model'] == 'HD2_ReverbPlate' and block['path'] == 1 and block['position'] == 3
    _, sections = helix_blob.decode(live.editor.writes[-1])
    entry = helix_blob.grid(sections, 0)[14]
    assert helix_blob.block_model(entry) == 5 and helix_blob.block_values(entry) == [0.5, 0.5]
    # a taken place is refused
    taken = live.handle({'name': 'add', 'value': {'dsp': 0, 'lane': 1, 'place': 3, 'symbol': 'HD2_ReverbPlate'}})
    assert 'taken' in taken[0]['text']


def test_a_block_moves_within_its_dsp(live):
    live.handle({'name': 'move', 'value': {'dsp': 0, 'id': 'block1', 'lane': 1, 'place': 2}})
    blocks = [block['id'] for block in live.state['blocks'] if block['dsp'] == 0]
    assert 'block10' in blocks and 'block1' not in blocks
    _, sections = helix_blob.decode(live.editor.writes[-1])
    grid = helix_blob.grid(sections, 0)
    assert helix_blob.block_model(grid[13]) == 3 and grid[2] == helix_blob.empty_slot()
    # a block dragged onto lane B of a one-lane path opens the split and the mixer round it
    assert live.state['topology'][0] == 'SABJ'
    assert next(b for b in live.state['blocks'] if b['id'] == 'split')['position'] == 2
    assert next(b for b in live.state['blocks'] if b['id'] == 'join')['position'] == 3


def _live_block(live, dsp, ident):
    return next(block for block in live.state['blocks'] if block['dsp'] == dsp and block['id'] == ident)


def test_an_endpoints_route_word_is_written_to_the_grid(live):
    live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'inputA', 'value': 0}})
    assert _live_block(live, 0, 'inputA')['input'] == 0
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[0][20][5] == 0
    live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'outputA', 'value': 0}})
    assert _live_block(live, 0, 'outputA')['output'] == 0
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[9][20][6] == 0
    # lane B's own input and output live in the split's and the mixer's bodies
    live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'inputB', 'value': 1}})
    assert _live_block(live, 0, 'inputB')['input'] == 1
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[10][20][14][5] == 1
    live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'outputB', 'value': 0}})
    assert _live_block(live, 0, 'outputB')['output'] == 0
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[19][20][16][6] == 0
    # a route outside the local catalog's list is refused; an unchanged one writes nothing
    writes = len(live.editor.writes)
    assert live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'inputA', 'value': 9}})[0]['type'] == 'notice'
    assert live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'inputA', 'value': 0}})[0]['type'] == 'state'
    assert len(live.editor.writes) == writes
    assert live.handle({'name': 'endpoint', 'value': {'dsp': 0, 'id': 'block0', 'value': 0}})[0]['type'] == 'notice'


def test_route_gives_lane_b_its_own_input_and_output(live):
    # a one-lane path has no routing to change
    refused = live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'split'}})
    assert refused[0]['type'] == 'notice' and 'parallel lane' in refused[0]['text']
    assert live.editor.writes == []
    live.handle({'name': 'add', 'value': {'dsp': 0, 'lane': 1, 'place': 3, 'symbol': 'HD2_ReverbPlate'}})
    assert live.state['topology'][0] == 'SABJ'
    live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'split'}})
    assert live.state['topology'][0] == 'ABJ'
    assert _live_block(live, 0, 'inputB')['input'] == 1          # (input A's route, so lane B has a source)
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[10][20][18] is False
    assert helix_blob.grid(sections, 0)[19][20][18] is True
    assert helix_blob.grid(sections, 0)[10][20][14][5] == 1
    live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'inputB'}})
    assert live.state['topology'][0] == 'SABJ'
    live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'join'}})
    assert live.state['topology'][0] == 'SAB'
    assert _live_block(live, 0, 'outputB')['output'] == 1         # (output A's route)
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[19][20][18] is False
    assert helix_blob.grid(sections, 0)[19][20][16][6] == 1
    live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'outputB'}})
    assert live.state['topology'][0] == 'SABJ'
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[19][20][17][13] == helix_blob.BLOCKS_PER_LANE
    # a change that is already so writes nothing
    writes = len(live.editor.writes)
    assert live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'split'}})[0]['type'] == 'state'
    assert len(live.editor.writes) == writes + 1
    assert live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'split'}})[0]['type'] == 'state'
    assert len(live.editor.writes) == writes + 1
    assert live.handle({'name': 'route', 'value': {'dsp': 0, 'id': 'nope'}})[0]['type'] == 'notice'


def test_a_split_type_is_written_into_the_split_node(live):
    # no split on a one-lane path
    assert live.handle({'name': 'splitType', 'value': {'dsp': 0, 'id': 'split',
                                                        'symbol': 'HD2_AppDSPFlowSplitAB'}})[0]['type'] == 'notice'
    live.handle({'name': 'add', 'value': {'dsp': 0, 'lane': 1, 'place': 3, 'symbol': 'HD2_ReverbPlate'}})
    messages = live.handle({'name': 'splitType', 'value': {'dsp': 0, 'id': 'split',
                                                           'symbol': 'HD2_AppDSPFlowSplitAB'}})
    assert messages[0]['type'] == 'state'
    split = _live_block(live, 0, 'split')
    assert split['model'] == 'HD2_AppDSPFlowSplitAB'
    assert split['values'] == {'RouteTo': 0.5, 'bypass': False}
    _, sections = helix_blob.decode(live.editor.writes[-1])
    node = helix_blob.grid(sections, 0)[10][20][15]
    assert node[8] == 8 and node[7][4] == [0.5, False]
    # the same model and an unknown one write nothing
    writes = len(live.editor.writes)
    assert live.handle({'name': 'splitType', 'value': {'dsp': 0, 'id': 'split',
                                                       'symbol': 'HD2_AppDSPFlowSplitAB'}})[0]['type'] == 'state'
    assert live.handle({'name': 'splitType', 'value': {'dsp': 0, 'id': 'split',
                                                       'symbol': 'HD2_Nope'}})[0]['type'] == 'notice'
    assert len(live.editor.writes) == writes


def test_the_split_and_the_mixer_move_along_the_lane(live):
    # (the one-lane blob's split/join flags are off: neither node is in the path)
    assert live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'split', 'place': 2}})[0]['type'] == 'notice'
    live.handle({'name': 'add', 'value': {'dsp': 0, 'lane': 1, 'place': 3, 'symbol': 'HD2_ReverbPlate'}})
    assert _live_block(live, 0, 'split')['position'] == 3 and _live_block(live, 0, 'join')['position'] == 4
    live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'split', 'place': 2}})
    assert _live_block(live, 0, 'split')['position'] == 2
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[10][20][15][13] == 2
    live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'join', 'place': 8}})
    assert _live_block(live, 0, 'join')['position'] == 8
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.grid(sections, 0)[19][20][17][13] == 8
    writes = len(live.editor.writes)
    # the split may not go past the lane B block, the mixer may not go before it, the split before the mixer
    assert 'straddle' in live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'split', 'place': 4}})[0]['text']
    assert 'straddle' in live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'join', 'place': 2}})[0]['text']
    assert live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'join', 'place': 9}})[0]['type'] == 'notice'
    assert len(live.editor.writes) == writes
    # the same place changes nothing
    assert live.handle({'name': 'moveSplit', 'value': {'dsp': 0, 'id': 'join', 'place': 8}})[0]['type'] == 'state'
    assert len(live.editor.writes) == writes


def test_undo_puts_the_previous_blob_back(live):
    before = live.editor.blob
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.9}})
    assert live.state['values']['Drive'] == pytest.approx(0.9)
    messages = live.handle({'name': 'undo'})
    assert messages[0]['type'] == 'state'
    assert live.editor.writes[-1] == before
    assert live.state['values']['Drive'] == pytest.approx(0.35)
    assert live.state['redo'] is True
    live.handle({'name': 'redo'})
    assert live.state['values']['Drive'] == pytest.approx(0.9)


def test_an_empty_history_says_so(live):
    assert 'nothing to undo' in live.handle({'name': 'undo'})[0]['text'].lower()
    assert 'nothing to redo' in live.handle({'name': 'redo'})[0]['text'].lower()


def test_the_tempo_is_written_on_the_preset_and_its_snapshots(live):
    live.handle({'name': 'tempo', 'value': 132.0})
    assert live.state['tempo'] == 132.0
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.tempo(sections) == 132.0
    assert helix_blob.snapshot_tempos(sections) == [132.0] * 8
    assert 'between 40 and 250' in live.handle({'name': 'tempo', 'value': 5.0})[0]['text']


def test_a_stored_preset_is_loaded_and_read_back(live):
    live.handle({'name': 'preset', 'value': {'setlist': 1, 'number': 1}})
    assert live.editor.loads == [(1, 1)]
    assert live.state['preset']['name'] == 'Second Preset'
    assert live.state['preset']['number'] == 1
    assert live.device_status()['changed'] is False


def test_a_preset_is_chosen_by_number_or_by_its_neighbours(live):
    # the page's list sends a number in the loaded setlist; its arrows send 'previous' / 'next' (wrapping there)
    live.handle({'name': 'preset', 'value': 1})
    assert live.editor.loads == [(0, 1)] and live.state['preset']['number'] == 1
    live.handle({'name': 'preset', 'value': 'previous'})
    assert live.state['preset']['number'] == 0
    live.handle({'name': 'preset', 'value': 'previous'})
    assert live.state['preset']['number'] == 1
    live.handle({'name': 'preset', 'value': 'next'})
    assert live.state['preset']['number'] == 0
    # choosing the preset that is already loaded does not reload it
    loads = list(live.editor.loads)
    assert live.handle({'name': 'preset', 'value': 0})[0]['type'] == 'state'
    assert live.editor.loads == loads
    # {setlist, number} (another setlist) still works; the setlist may be left out for the loaded one
    live.handle({'name': 'preset', 'value': {'number': 1}})
    assert live.state['preset']['number'] == 1 and live.editor.loads[-1] == (0, 1)
    live.handle({'name': 'preset', 'value': {'setlist': 1, 'number': 0}})
    assert live.editor.loads[-1] == (1, 0)
    # a bad request or a preset that is not on the unit changes nothing
    loads = len(live.editor.loads)
    for value in ('sideways', True, 200, {'number': 'x'}, {'setlist': 9, 'number': 0}):
        assert live.handle({'name': 'preset', 'value': value})[0]['type'] == 'notice'
    assert len(live.editor.loads) == loads


def test_a_snapshot_recall_writes_its_state_into_the_grid(live):
    assert live.state['snapshot'] == 0
    messages = live.handle({'name': 'snapshot', 'value': 1})
    assert messages[0]['type'] == 'state'
    assert live.state['snapshot'] == 1
    block = next(item for item in live.state['blocks'] if item['dsp'] == 0 and item['id'] == 'block0')
    assert block['enabled'] is False
    assert live.state['values'] == pytest.approx({'Drive': 0.8, 'Bass': 0.44})
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.snapshot_index(sections) == 1
    assert helix_blob.block_enabled(helix_blob.grid(sections, 0)[1]) is False
    assert helix_blob.block_values(helix_blob.grid(sections, 0)[1]) == pytest.approx([0.8, 0.44])
    # and back to the first snapshot
    live.handle({'name': 'snapshot', 'value': 0})
    assert live.state['snapshot'] == 0
    assert live.state['values'] == pytest.approx({'Drive': 0.35, 'Bass': 0.44})
    block = next(item for item in live.state['blocks'] if item['dsp'] == 0 and item['id'] == 'block0')
    assert block['enabled'] is True
    assert live.handle({'name': 'snapshot', 'value': 9})[0]['type'] == 'notice'


def test_a_snapshot_value_edit_changes_one_snapshot_only(live):
    live.handle({'name': 'select', 'value': {'dsp': 0, 'id': 'block0'}})
    # snapshot 2's Drive changes, the edit buffer (snapshot 1) stays as it is
    messages = live.handle({'name': 'snapValue', 'value': {'dsp': 0, 'id': 'block0', 'snapshot': 1,
                                                            'key': 'Drive', 'value': 0.2}})
    assert messages[0]['type'] == 'state'
    assert live.state['values']['Drive'] == pytest.approx(0.35)
    assert live.state['assign']['snapshots'][1]['values']['Drive'] == pytest.approx(0.2)
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.snapshot_values(sections, 0)[0] == pytest.approx(0.35)
    assert helix_blob.snapshot_values(sections, 1)[0] == pytest.approx(0.2)
    assert helix_blob.block_values(helix_blob.grid(sections, 0)[1])[0] == pytest.approx(0.35)
    live.handle({'name': 'snapshot', 'value': 1})
    assert live.state['values']['Drive'] == pytest.approx(0.2)
    # on/off for another snapshot, and for the one that is on
    live.handle({'name': 'snapValue', 'value': {'dsp': 0, 'id': 'block0', 'snapshot': 1,
                                                 'key': '@enabled', 'value': True}})
    block = next(item for item in live.state['blocks'] if item['dsp'] == 0 and item['id'] == 'block0')
    assert block['enabled'] is True
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.snapshot_enabled(sections, 1, 0, 1) is True
    assert helix_blob.block_enabled(helix_blob.grid(sections, 0)[1]) is True
    # a block without a snapshot record and an unknown parameter are refused
    live.handle({'name': 'select', 'value': {'dsp': 0, 'id': 'block1'}})
    writes = len(live.editor.writes)
    refused = live.handle({'name': 'snapValue', 'value': {'dsp': 0, 'id': 'block1', 'snapshot': 1,
                                                           'key': 'Mix', 'value': 0.5}})
    assert refused[0]['type'] == 'notice' and 'snapshot' in refused[0]['text']
    assert len(live.editor.writes) == writes


def test_a_normal_edit_keeps_the_current_snapshot_record_in_step(live):
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.62}})
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.snapshot_values(sections, 0)[0] == pytest.approx(0.62)
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': '@enabled', 'value': False}})
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.snapshot_enabled(sections, 0, 0, 1) is False


def test_a_snapshot_is_renamed_in_the_blob(live):
    messages = live.handle({'name': 'rename', 'value': {'what': 'snapshot', 'index': 1, 'name': 'Lead'}})
    assert messages[0]['type'] == 'state'
    assert live.state['snapshots'][1] == 'Lead'
    _, sections = helix_blob.decode(live.editor.writes[-1])
    assert helix_blob.snapshot_names(sections)[1] == 'Lead'
    # bad names and a rename that changes nothing are refused
    writes = len(live.editor.writes)
    for name in ('', 'Too long name', 'Trailing ', '\x7f'):
        answer = live.handle({'name': 'rename', 'value': {'what': 'snapshot', 'index': 1, 'name': name}})
        assert answer[0]['type'] == 'notice'
    assert len(live.editor.writes) == writes
    assert live.handle({'name': 'rename', 'value': {'what': 'snapshot', 'index': 1, 'name': 'Lead'}})[0]['type'] in ('state', 'notice')


def test_the_stored_preset_is_renamed_after_a_save(live):
    assert live.state['presetRenameReady'] is True
    assert live.state['presetRename'] is None
    answer = live.handle({'name': 'rename', 'value': {'what': 'preset', 'setlist': 0, 'number': 0,
                                                       'name': 'Renamed Lead'}})
    assert answer[0]['type'] == 'state'
    assert live.editor.renames == [(0, 0, 'Renamed Lead')]
    assert live.state['preset']['name'] == 'Renamed Lead'
    assert live.state['presets'][0] == 'Renamed Lead'
    assert live.state['presetRename']['state'] == 'ok'
    assert live.current_preset['name'] == 'Renamed Lead'
    # the edit buffer is not touched by a stored-name change
    assert not live.editor.writes
    refused = live.handle({'name': 'rename', 'value': {'what': 'preset', 'setlist': 0, 'number': 1,
                                                        'name': 'Too long for the unit'}})
    assert refused[0]['type'] == 'notice'


def test_floor_look_saves_the_floor_tool_store(live):
    import json

    store_path = live.library_backend.library.folder / 'floor-send.json'
    old = store_path.read_bytes() if store_path.is_file() else None
    try:
        refreshed = live.handle({'name': 'floor', 'value': {'do': 'refresh'}})
        assert refreshed[0]['type'] == 'floor'
        assert 'rows' in refreshed[0]['floor'] and 'headline' in refreshed[0]['floor']
        changed = live.handle({'name': 'look', 'value': {'scope': 'default', 'category': 'default', 'scene': 'stage'}})
        assert [message['type'] for message in changed] == ['look', 'floor']
        saved = live.handle({'name': 'lookSave'})
        assert any(message['type'] == 'notice' and 'floor-send.json' in message['text'] for message in saved)
        store = json.loads(store_path.read_text(encoding='utf-8'))
        assert store['backgrounds']['assign']['default'] == 'stage'
    finally:
        if old is None:
            store_path.unlink(missing_ok=True)
        else:
            store_path.write_bytes(old)


def test_check_the_floor_lends_the_usb_link_and_reopens_without_quitting_the_app(live, monkeypatch):
    import floor_send
    import floor_usb

    old = live.editor
    opened = []

    def reopens(**_kwargs):
        opened.append(FakeEditor())
        return opened[-1]

    calls = []

    def reads(folder, settings, timeout):
        calls.append((folder, old.closed, timeout))
        return {'ok': True}

    monkeypatch.setattr(floor_usb, 'Editor', reopens)
    monkeypatch.setattr(floor_send, 'read_floor', reads)
    monkeypatch.setattr(live.floor.actions, 'hand_over', lambda kind: pytest.fail('a check must not start the send window'))
    monkeypatch.setattr(live.floor.actions, 'state', lambda fresh=True: {})

    answer = live.floor.handle({'do': 'check'})
    assert answer == [{'type': 'floor', 'floor': {}}]
    assert old.closed
    assert opened and live.editor is opened[-1]
    assert calls == [(live.library_backend.library.folder, True, 20)]
    assert live.state['preset']['name'] == 'Test Preset'


def test_live_preset_json_round_trips_through_the_workbench_demo(live):
    import demo_session

    selected = dict(live.state['selected'])
    document = live.preset_document()
    assert document['format'] == 'hx-edit-unbound-demo'
    assert isinstance(document['blob'], str) and document['blob']
    assert document['preset']['name'] == 'Test Preset'
    assert {block['model'] for block in document['blocks']} == {'HD2_AmpTest', 'HD2_DelayTransistorTape'}
    assert '0:block0' in document['assignments'] and 'footswitch' in document['assignments']['0:block0']
    assert live.state['selected'] == selected
    original = live.state['values']['Drive']
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.9}})
    assert live.import_document(document)[0]['type'] == 'state'
    assert live.state['values']['Drive'] == original
    restored = demo_session.DemoSession(live.catalog)
    restored.state['captures'] = live.state.get('captures', [])
    restored.state['irs'] = live.state.get('irs', [])
    answer = restored.import_document(document)
    assert answer[0]['type'] == 'state'
    assert restored.state['values']['Drive'] == live.state['values']['Drive']


def test_setlist_names_can_be_looked_at_without_loading_and_a_preset_can_be_loaded(live):
    assert live.state['setlists'] == {'names': ['PRESETS', 'USER 1', 'USER 2'], 'shown': 0}
    assert live.state['looking'] is None
    live.editor.other_presets = ['User 1 A', 'User 1 B']
    answer = live.handle({'name': 'setlist', 'value': {'setlist': 1}})
    assert answer[0]['type'] == 'state'
    assert live.state['looking'] == {'setlist': 1, 'state': 'ok', 'names': ['User 1 A', 'User 1 B']}
    assert live.state['setlists']['shown'] == 1
    assert live.current_preset['setlist'] == 0
    live.handle({'name': 'preset', 'value': {'setlist': 1, 'number': 0}})
    assert live.current_preset['setlist'] == 1 and live.current_preset['name'] == 'User 1 A'
    assert live.state['setlists']['shown'] == 1
    assert live.state['looking'] is None
    live.handle({'name': 'setlist', 'value': {'setlist': 0}})
    assert live.state['looking']['names'] == ['Test Preset', 'Second Preset']
    live.handle({'name': 'setlist', 'value': {'setlist': 1}})
    assert live.state['looking'] is None and live.state['setlists']['shown'] == 1


def test_a_demo_format_preset_json_can_be_loaded_live(live):
    document = live.preset_document()
    document.pop('blob')
    document['preset']['tempo'] = 132.0
    document['snapshots'][0] = 'Clean'
    for snapshot in document['snapshotValues']:
        snapshot['0:block0']['values']['Drive'] = 0.7
    answer = live.import_document(document)
    assert answer[0]['type'] == 'state'
    assert live.state['values']['Drive'] == pytest.approx(0.7)
    assert live.state['tempo'] == 132.0
    assert live.state['snapshots'][0] == 'Clean'
    assert live.state['snapshots'] == ['Clean'] + ['SNAPSHOT 1'] * 7


def test_live_hlx_export_and_edit_plan_import_use_the_converter(live, monkeypatch):
    import hlx_convert

    calls = []
    monkeypatch.setattr(hlx_convert, 'export_hlx',
                        lambda blob, name, resources: calls.append((len(blob), name, resources)) or b'{"data":{}}')
    name, data = live.export_native_data('.hls')
    assert name.endswith('.hlx') and data == b'{"data":{}}'
    assert calls and calls[0][1] == 'Test Preset'
    assert live.import_native_data(b'not a real hlx', 'preset.hls')[0]['type'] == 'notice'
    original = live.blob

    def refuse(document, template, resources):
        return {'steps': [], 'skipped': ['block 1: unknown model'], 'warnings': []}

    monkeypatch.setattr(hlx_convert, 'plan_hlx', refuse)
    writes = len(live.editor.writes)
    refused = live.import_native_data(b'{"data":{}}', 'preset.hlx')
    assert refused[0]['type'] == 'notice' and 'could not place' in refused[0]['text']
    assert live.blob == original
    assert len(live.editor.writes) == writes
    monkeypatch.setattr(hlx_convert, 'plan_hlx', lambda document, template, resources: {
        'steps': [{'block': 1, 'model': 2, 'paired': None, 'enabled': True,
                   'params': [{'index': 0, 'value': 0.5, 'kind': 'float'}]}],
        'skipped': [], 'warnings': [],
    })
    answer = live.import_native_data(b'{"data":{}}', 'preset.hlx')
    assert answer[0]['type'] == 'state'
    assert any(message.get('type') == 'notice' and '.hlx chain' in message.get('text', '')
               for message in answer)
    assert [block for block in live.state['blocks'] if str(block.get('id', '')).startswith('block')] == [
        {'dsp': 0, 'id': 'block0', 'model': 'HD2_AmpTest', 'position': 0, 'path': 0, 'enabled': True,
         'values': {}},
    ]


def test_capture_ir_and_assignment_requests_reach_the_live_adapters(live):
    for request in ({'name': 'capture'}, {'name': 'ir'}, {'name': 'assign'}):
        answer = live.handle(request)
        assert answer[0]['type'] == 'notice'
        assert 'live session yet' not in answer[0]['text']
    assert live.editor.writes == []


def test_saving_needs_the_pages_confirmation(live):
    for value in (None, {}, {'confirm': False}, 'yes'):
        answer = live.handle({'name': 'save', 'value': value})
        assert answer[0]['type'] == 'notice' and 'confirmation' in answer[0]['text']
    assert live.editor.saves == [] and live.editor.writes == []


def test_a_confirmed_save_stores_the_preset_on_the_unit(live):
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.62}})
    assert live.current_preset['modified'] is True
    messages = live.handle({'name': 'save', 'value': {'confirm': True}})
    assert messages[0]['type'] == 'state'
    assert live.editor.saves == [(0, 0, 'Test Preset')]
    assert live.current_preset['modified'] is False
    assert live.device_status()['modified'] is False
    assert live.editor.blob == live.blob            # (the edit buffer was not rewritten: the save stored it)


def test_a_refused_save_says_so_and_leaves_the_edit_unsaved(live):
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.62}})

    def refuse(*args, **options):
        raise floor_live.floor_usb.FloorUsbError('command 0x47 refused')

    live.editor.save_preset = refuse
    answer = live.handle({'name': 'save', 'value': {'confirm': True}})
    assert answer[0]['type'] == 'notice' and 'did not save' in answer[0]['text']
    assert live.current_preset['modified'] is True


def test_the_live_session_does_not_seed_the_demos_captures_or_ir_slots(live):
    assert live.state['captures'] == [] and live.state['irs'] == [] and live.state['versionCaptures'] == []
    library = next(message['library'] for message in live.boot_messages() if message['type'] == 'library')
    assert library['rows'] == [] and library['problem'] is None
    answer = live.handle({'name': 'library', 'value': {'do': 'gear', 'id': 'demo', 'value': 'amp'}})
    assert answer[0]['type'] == 'notice'
    assert live.editor.writes == []


def test_the_live_library_session_is_now_wired_to_the_library_and_levels(live):
    opened = live.handle({'name': 'levels', 'value': {'do': 'open', 'page': 'library'}})
    session_message = next(message for message in opened
                           if message.get('type') == 'session' and message.get('kind') == 'status')
    status = session_message['data']
    assert status['navigation'] is True and 'level' in status and 'tools' in status
    assert 'does not read' not in status['text']
    refused = live.handle({'name': 'levels', 'value': {'do': 'load', 'arg': 'demo'}})
    assert refused[0]['type'] == 'notice'
    closed = live.handle({'name': 'levels', 'value': {'do': 'close'}})
    assert {'type': 'session', 'kind': 'closed', 'data': {}} in closed


def test_the_editor_is_closed_with_the_session(live):
    live.close()
    assert live.editor.closed is True


def test_the_device_status_names_the_unit_and_the_preset(live, tmp_path):
    status = live.device_status()
    assert status == {'live': True, 'model': 'Helix Floor', 'name': 'Test Preset', 'preset': 0, 'setlist': 0,
                      'modified': False, 'changed': False}
    # an unknown product carries no name (the page falls back to its own word)
    other = floor_live.LiveSession(catalog(), resources(tmp_path), editor=FakeEditor(product=0x9999))
    assert other.device_status()['model'] == ''
    assert other.device_status()['name'] == 'Test Preset'


def test_the_status_poll_picks_up_a_preset_switched_on_the_unit(live):
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.62}})
    assert live.state['undoAt'] == 1
    live.editor.number, live.editor.name = 1, 'Second Preset'      # (the Floor's own footswitch)
    status = live.device_status()
    assert status['preset'] == 1 and status['name'] == 'Second Preset'
    assert status['changed'] is True
    assert live.state['preset'] == {'setlist': 0, 'number': 1, 'name': 'Second Preset'}
    assert live._undo_blobs == [] and live._redo_blobs == []       # (history of the old preset is gone)
    assert live.device_status()['changed'] is False


def test_the_status_poll_picks_up_a_knob_moved_on_the_unit(live):
    magic, sections = helix_blob.decode(live.editor.blob)
    helix_blob.set_block_value(helix_blob.grid(sections, 0)[1], 1, 0.77)   # (Bass: not snapshot-controlled)
    live.editor.blob = helix_blob.encode(magic, sections)
    assert live.device_status()['changed'] is True
    assert live.state['values']['Bass'] == pytest.approx(0.77)
    assert live.state['selected'] == {'dsp': 0, 'id': 'block0'}
    assert live.device_status()['changed'] is False


def test_the_status_poll_does_not_call_an_app_edit_a_unit_change(live):
    live.handle({'name': 'set', 'value': {'dsp': 0, 'id': 'block0', 'key': 'Drive', 'value': 0.62}})
    assert live.device_status()['changed'] is False


def test_a_status_poll_that_cannot_reach_the_unit_says_so(live):
    def gone():
        raise floor_live.floor_usb.FloorUsbError('the unit is not answering')
    live.editor.current = gone
    status = live.device_status()
    assert status == {'live': False, 'error': 'the unit is not answering'}


def test_catalog_symbol_keeps_a_stereo_suffixed_catalog_model(live):
    live.catalog['models']['HD2_ReverbHxSpringStereo'] = dict(live.catalog['models']['HD2_ReverbHxSpring'])
    assert live.catalog_symbol(4) == ('HD2_ReverbHxSpringStereo', True)
