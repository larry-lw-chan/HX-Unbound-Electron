"""The controller/footswitch assignment codec: hand-built sections in the shapes the docs describe."""
import copy

import helix_assign as assign


def _table(*sources):
    """A section-4 array with None everywhere except the (index, value) pairs given."""
    by_source = [None] * 20
    for index, value in sources:
        by_source[index] = value
    return by_source


def _item(place, inner):
    return {0: place, 1: inner}


def _param(place, source, block, param, *, min=0.0, max=1.0, setting=False, extra=None):
    inner = {0: source, 1: 4, 2: min, 3: max, 4: 0, 5: block,
             6: {28: block // 20, 29: param, 41: setting}, 7: 0, 13: False}
    inner.update(extra or {})
    return _item(place, inner)


def _bypass(place, source, block, *, cc=None, extra=None):
    inner = {0: source, 1: cc if cc is not None else 0, 2: None, 3: None,
             4: 2, 5: block, 9: 5, 13: False}
    inner.update(extra or {})
    return _item(place, inner)


def _sections(*sources):
    return {4: _table(*sources), 3: {8: [None] * 20}}


def test_parse_reads_parameters_by_target_and_bypasses_by_key_9():
    sections = _sections(
        (1, [_param(9, 1, 22, 3, min=0.25, max=0.75)]),
        (3, [_bypass(0, 3, 3, extra={1: 0})]),
        (6, [_param(0, 6, 5, 1)]),
        (18, [_bypass(1, 18, 9, cc=77), _param(2, 18, 9, 5, extra={1: 42, 7: 99}),
              _param(3, 18, 7, 1, extra={1: 77, 7: 12})]),
        (19, [{0: 0, 1: {0: 19, 1: 4, 2: 0, 3: 60, 4: 1, 5: 8, 8: 45, 13: False}}]),
    )
    found = assign.parse(sections)
    assert [(item['kind'], item['source'], item['block']) for item in found] == [
        ('param', 1, 22), ('bypass', 3, 3), ('param', 6, 5),
        ('bypass', 18, 9), ('param', 18, 9), ('param', 18, 7), ('global', 19, 8),
    ]
    first = found[0]
    assert first['place'] == 9                    # not the block, which is 22
    assert (first['dsp'], first['grid']) == (1, 2)
    assert (first['param'], first['setting']) == (3, False)
    assert (first['min'], first['max']) == (0.25, 0.75)
    assert first['cc'] is None and first['bypass'] is None
    assert found[1]['cc'] is None and found[1]['bypass'] == 5
    assert found[1]['min'] == 0.0 and found[1]['max'] == 1.0
    assert found[2]['dsp'] == 0 and found[2]['grid'] == 5
    # MIDI key 1 is the CC; key 7 is only a fallback (here it is a decoy).
    assert found[3]['cc'] == 77 and found[3]['bypass'] == 5
    assert found[3]['param'] is None
    assert found[4]['kind'] == 'param' and found[4]['cc'] == 42
    assert found[5]['kind'] == 'param' and found[5]['cc'] == 77
    assert found[6]['param'] is None and found[6]['global'] == 45
    assert found[6]['dsp'] == 0                 # no target: block // 20
    assert found[6]['cc'] is None


def test_parse_skips_what_it_cannot_name_and_never_returns_source_zero():
    sections = {4: [
        [_param(0, 0, 1, 0)],                                # "nothing" holds no assignment
        [None, 'not a map', {1: None}, {0: 0, 1: {4: 0, 5: 1, 6: {28: 0}}},
         {0: 0, 1: {0: 1, 1: 4, 5: 1, 6: {29: 0}, 9: None}},
         {0: 0, 1: {0: 1, 1: 4, 5: 1, 6: {29: -1}}},
         {0: 0, 1: {0: 1, 1: 4, 5: 1, 6: {29: 0}}},
         {0: 0, 1: {0: 1, 1: 4, 5: '1', 6: {29: 0}}}],
    ]}
    found = assign.parse(sections)
    assert len(found) == 1
    assert found[0]['block'] == 1 and found[0]['param'] == 0
    assert assign.parse(None) == [] and assign.parse({4: 'bad'}) == []


def test_parse_carries_the_model_setting_flag():
    sections = _sections((1, [_param(0, 1, 2, 0, setting=True)]))
    setting = assign.parse(sections)[0]
    assert setting['kind'] == 'param' and setting['setting'] is True
    # controls_for only names ordinary parameters, not @-settings.
    assert assign.controls_for(sections, 0, 2, 3)[0]['controller'] == 0


def test_for_block_and_controls_for_merge_into_session_state():
    sections = _sections(
        (1, [_param(0, 1, 3, 2, min=1, max=4)]),
        (18, [_param(0, 18, 3, 1, extra={1: 77, 7: 77})]),
        (6, [_bypass(0, 6, 3)]),
    )
    assert [item['kind'] for item in assign.for_block(sections, 3)] == ['param', 'bypass', 'param']
    assert assign.for_block(sections, 999) == []
    assert assign.for_block(sections, True) == []
    controls = assign.controls_for(sections, 0, 3, 4)
    assert controls == {
        0: {'controller': 0, 'min': 0.0, 'max': 1.0, 'cc': 0},
        1: {'controller': 18, 'min': 0.0, 'max': 1.0, 'cc': 77},
        2: {'controller': 1, 'min': 1.0, 'max': 4.0, 'cc': 0},
        3: {'controller': 0, 'min': 0.0, 'max': 1.0, 'cc': 0},
    }
    assert assign.controls_for(sections, 0, 3, ['a', 'b', 'c', 'd']) == controls
    assert assign.controls_for(sections, 2, 0, 4) == {}
    assert assign.controls_for(sections, 0, 3, -1) == {}


def test_set_controller_creates_a_twenty_entry_table_and_a_new_source_list():
    sections = {}
    assert assign.set_controller(sections, 0, 3, 2, 4, 6, min=0.2, max=0.8) is True
    assert len(sections[4]) == 20 and sections[4][6] is not None
    assert all(entry is None for index, entry in enumerate(sections[4]) if index != 6)
    [entry] = sections[4][6]
    assert entry[0] == 0
    inner = entry[1]
    assert inner == {0: 6, 1: 4, 2: 0.2, 3: 0.8, 4: 0, 5: 3,
                     6: {28: 0, 29: 2, 41: False}, 7: 0, 13: False}
    assert assign.parse(sections)[0]['param'] == 2


def test_set_controller_readds_the_same_target_with_a_fresh_place_and_preserves_others():
    unrelated_list = [_param(0, 1, 22, 1)]
    unrelated = copy.deepcopy(unrelated_list)
    sections = _sections((1, unrelated_list), (6, [_param(4, 6, 5, 1, extra={99: 'keep'})]))
    before = copy.deepcopy(sections[4][1])

    assert assign.set_controller(sections, 0, 5, 2, 5, 6, min=0.1, max=0.9) is True
    assert [entry[0] for entry in sections[4][6]] == [4, 5]
    added = sections[4][6][1][1]
    assert (added[2], added[3]) == (0.1, 0.9)
    assert sections[4][1] == before == unrelated_list == unrelated

    # A new parameter in another existing source gets the next free place there.
    assert assign.set_controller(sections, 1, 0, 1, [0, 1], 1) is True
    assert [entry[0] for entry in sections[4][1]] == [0, 1]
    assert sections[4][1][0] == before[0]


def test_set_controller_moves_and_reshapes_the_assignment_and_keeps_its_other_fields():
    inner = {0: 6, 1: 4, 2: 0.3, 3: 0.7, 4: 0, 5: 5, 6: {28: 0, 29: 1, 41: False, 120: 'keep'},
             7: 0, 13: False, 99: 'field'}
    sections = _sections((6, [_item(2, inner)]), (7, [_param(0, 7, 9, 0)]))
    assert assign.set_controller(sections, 0, 5, 1, 5, 7) is True
    assert sections[4][6] is None
    moved = sections[4][7][-1]
    assert moved[0] == 1                          # next free place at the destination
    assert moved[1] is not inner or moved[1] == inner
    assert moved[1][99] == 'field' and moved[1][6][120] == 'keep'
    assert (moved[1][2], moved[1][3]) == (0.3, 0.7)
    assert moved[1][0] == 7
    assert sections[4][7][0][0] == 0              # the other target is untouched
    assert len(assign.parse(sections)) == 2

    # Setting a target that is already in the destination keeps its place.
    assert assign.set_controller(sections, 0, 5, 1, 5, 7, min=0.4, max=0.6) is True
    assert [entry[0] for entry in sections[4][7]] == [0, 1]
    assert (moved[1][2], moved[1][3]) == (0.4, 0.6)
    assert len(assign.parse(sections)) == 2


def test_set_controller_removes_a_target_from_every_source_and_prunes_only_those_lists():
    sections = _sections(
        (6, [_param(0, 6, 2, 0), _param(1, 6, 2, 1)]),
        (7, [_param(0, 7, 2, 0)]),
        (8, [_param(0, 8, 2, 0), _param(1, 8, 2, 1)]),
    )
    assert assign.set_controller(sections, 0, 2, 0, 2, 0) is True
    assert len(sections[4][6]) == 1 and sections[4][6][0][1][6][29] == 1
    assert sections[4][7] is None
    assert len(sections[4][8]) == 1 and sections[4][8][0][1][6][29] == 1
    assert assign.set_controller(sections, 0, 2, 0, 2, 0) is True
    assert len(assign.parse(sections)) == 2


def test_set_controller_min_max_cc_and_source_19_shape():
    sections = {}
    assert assign.set_controller(sections, 1, 0, 1, 5, 18, cc=42) is True
    inner = sections[4][18][0][1]
    assert inner[1] == inner[7] == 42
    assert inner[6] == {28: 1, 29: 1, 41: False}
    assert assign.parse(sections)[0]['cc'] == 42

    # Keeping the CC while changing the travel.
    assert assign.set_controller(sections, 1, 0, 1, 5, 18, min=7, max=12) is True
    inner = sections[4][18][0][1]
    assert (inner[1], inner[7]) == (42, 42) and (inner[2], inner[3]) == (7.0, 12.0)
    assert assign.set_controller(sections, 1, 0, 1, 5, 18, cc=77) is True
    assert (inner[1], inner[7]) == (77, 77)

    # Off MIDI, key 1 is 4 again (not the old CC) and key 7 is cleared.
    assert assign.set_controller(sections, 1, 0, 1, 5, 19) is True
    inner = sections[4][19][0][1]
    assert (inner[1], inner[7]) == (4, 0) and inner[0] == 19
    assert sections[4][18] is None
    assert assign.parse(sections)[0]['source'] == 19

    # A fresh Snapshots assignment is shaped like any parameter assignment.
    assert assign.set_controller(sections, 0, 0, 0, 1, 19, min=0, max=1) is True
    snapshot = sections[4][19][-1][1]
    assert snapshot[0] == 19 and snapshot[4] == 0 and snapshot[6] == {28: 0, 29: 0, 41: False}
    assert snapshot[13] is False


def test_set_controller_uses_parameter_metadata_only_for_a_missing_end():
    params = [{'min': 7, 'max': 12}, {'min': True, 'max': False}]
    sections = {}
    assert assign.set_controller(sections, 0, 1, 0, params, 1) is True
    inner = sections[4][1][0][1]
    assert (inner[2], inner[3]) == (7.0, 12.0)
    assert assign.set_controller(sections, 0, 1, 1, params, 1) is True
    second = sections[4][1][1][1]
    assert (second[2], second[3]) == (1.0, 0.0)
    assert assign.set_controller(sections, 0, 1, 0, params, 1, min=3) is True
    inner = sections[4][1][0][1]
    assert (inner[2], inner[3]) == (3.0, 12.0)


def test_set_controller_rejects_bad_input_without_changing_anything():
    original = _sections((6, [_param(0, 6, 1, 0)]))
    for args in [
        (2, 0, 0, 1, 6),              # dsp out of range
        (0, 20, 0, 1, 6),             # grid out of range
        (0, 0, -1, 1, 6),             # negative parameter
        (0, 0, 0, 1, 20),             # no such source
        (0, 0, 0, 1, True),           # bool is not a source
        (0, 0, 0, 1, 17),             # structural but reserved ordinal: allowed? see below
    ]:
        sections = copy.deepcopy(original)
        ok = assign.set_controller(sections, *args)
        if args[-1] == 17:
            assert ok is True and len(sections[4][17]) == 1
        else:
            assert ok is False and sections == original
    for kwargs in [{'min': 'low'}, {'max': float('nan')}, {'cc': 128}, {'cc': True}]:
        sections = copy.deepcopy(original)
        assert assign.set_controller(sections, 0, 1, 0, 1, 18, **{'cc': 3, **kwargs}) is False
        assert sections == original
    sections = copy.deepcopy(original)
    assert assign.set_controller(sections, 0, 1, 0, 2, 6, min='x') is False
    assert sections == original
    assert assign.set_controller(sections, 0, 1, 2, 2, 6) is False   # index == count
    assert assign.set_controller(sections, 0, 1, 0, 2, 6) is True
    bad = {4: 'not a list'}
    assert assign.set_controller(bad, 0, 0, 0, 1, 6) is False and bad == {4: 'not a list'}
    bad = {4: [None, None, None, None, None, None, 'not a list']}
    assert assign.set_controller(bad, 0, 0, 0, 1, 6) is False


def test_footswitch_source_helpers_are_helix_floor_ordinals():
    assert [assign.source_for_footswitch(n) for n in range(1, 12)] == list(range(6, 17))
    assert [assign.footswitch_for_source(source) for source in range(6, 17)] == list(range(1, 12))
    for bad in (0, 12, -1, True, '6'):
        assert assign.source_for_footswitch(bad) is None
    for bad in (0, 1, 17, 18, 19, None, True):
        assert assign.footswitch_for_source(bad) is None


def test_assign_bypass_writes_section_4_and_the_switch_table_and_leaves_parameters_alone():
    sections = _sections(
        (6, [_param(0, 6, 4, 1)]),
        (7, [_bypass(0, 7, 1)]),
    )
    switches = sections[3][8]
    switches[6] = [{10: 5, 11: {8: 9, 99: 'keep'}},
                   {10: 0, 11: {0: 2, 8: 4, 6: {28: 0, 29: 1, 41: False}}}]
    # A parameter target on the same switch and block must survive a bypass edit.
    sections[3][8][6].append({10: 0, 11: {0: 2, 8: 2, 6: {28: 0, 29: 0, 41: False}}})
    before_param = copy.deepcopy(sections[4][6][0])
    before_block_1 = copy.deepcopy(sections[4][7][0])

    assert assign.set_bypass_footswitch(sections, 2, 1) is True
    assert sections[4][6][0] == before_param
    assert sections[4][7][0] == before_block_1
    inner = sections[4][6][-1][1]
    assert inner[0] == 6 and inner[1] == 0 and (inner[2], inner[3]) == (None, None)
    assert inner[4] == 2 and inner[5] == 2 and inner[9] == 5 and inner[13] is False
    assert len(sections[4][6]) == 2
    # Only the parameter-looking switch entries for block 2 (the new one has 0:1) are left.
    on_switch = sections[3][8][6]
    assert sum(1 for item in on_switch if item[11].get(8) == 2) == 2
    assert any(item[11].get(0) == 2 for item in on_switch if item[11].get(8) == 2)
    assert any(item[11].get(0) == 1 for item in on_switch if item[11].get(8) == 2)

    bypass = [item for item in assign.parse(sections) if item['kind'] == 'bypass' and item['block'] == 2]
    assert len(bypass) == 1 and bypass[0]['source'] == 6 and bypass[0]['bypass'] == 5

    assert assign.set_bypass_footswitch(sections, 2, 1, on=False) is True
    assert sections[4][6] == [before_param]
    assert [item for item in sections[3][8][6] if item[11].get(8) == 2] == [
        {10: 0, 11: {0: 2, 8: 2, 6: {28: 0, 29: 0, 41: False}}}]
    assert any(item[11].get(8) == 9 for item in sections[3][8][6])


def test_assign_bypass_moves_between_sources_and_cleans_the_old_switch_entry():
    sections = _sections((6, [_bypass(0, 6, 5)]))
    sections[3][8][6] = [{10: 0, 11: {0: 1, 8: 5}}]
    assert assign.assign_bypass(sections, 5, 7) is True
    assert sections[4][6] is None and sections[3][8][6] is None
    assert sections[4][7][0][1][0] == 7 and sections[4][7][0][1][5] == 5
    assert [{11: item[11]} for item in sections[3][8][7]][0][11][8] == 5
    assert assign.assign_bypass(sections, 5, 0) is True
    assert assign.parse(sections) == []
    assert sections[3][8][7] is None


def test_assign_bypass_midi_carries_cc_and_is_removed_from_other_sources():
    sections = {}
    assert assign.assign_bypass(sections, 9, 18, cc=77) is True
    inner = sections[4][18][0][1]
    assert inner[1] == inner[7] == 77 and inner[9] == 5 and inner[4] == 2
    assert 3 not in sections                      # no section 3 to update
    assert assign.assign_bypass(sections, 9, 18) is True
    assert sections[4][18][0][1][1] == 77        # a missing cc keeps it
    assert assign.assign_bypass(sections, 9, 6) is True
    assert sections[4][18] is None
    assert sections[4][6][0][1][1] == 0
    assert assign.assign_bypass(sections, 9, 18, cc=128) is False
    assert sections[4][6][0][1][1] == 0
    assert assign.assign_bypass(sections, 9, 18, on=False) is True
    assert sections[4][6] is not None            # off removes only that source
    assert assign.assign_bypass(sections, 9, 0) is True
    assert sections[4][6] is None


def test_section_3_is_only_touched_when_it_exists_and_empty_tables_are_made_when_it_does():
    sections = {4: []}
    assert assign.set_bypass_footswitch(sections, 1, 2) is True
    assert 3 not in sections and len(sections[4]) == 20
    assert assign.set_bypass_footswitch(sections, 1, 2, on=False) is True
    assert sections[4][7] is None

    sections = {4: [], 3: {}}
    assert assign.assign_bypass(sections, 1, 7) is True
    assert len(sections[3][8]) == 20
    assert sections[3][8][7][0][11][8] == 1

    # A malformed switch list does not block the section-4 change.
    sections = {4: [], 3: {8: 'bad'}}
    assert assign.assign_bypass(sections, 1, 7) is True
    assert sections[4][7][0][1][9] == 5


def test_assign_bypass_rejects_bad_input_and_does_not_mutate():
    original = _sections((6, [_bypass(0, 6, 1)]))
    for args in [(40, 6), (-1, 6), (1, 20), (1, True), (1, 6, 1)]:
        sections = copy.deepcopy(original)
        assert assign.assign_bypass(sections, *args) is False
        assert sections == original
    sections = copy.deepcopy(original)
    assert assign.assign_bypass(sections, 1, 18, cc=128) is False and sections == original
    assert assign.assign_bypass(sections, 1, 18, on='off') is False and sections == original
    sections = copy.deepcopy(original)
    assert assign.set_bypass_footswitch(sections, 1, 0) is False
    assert assign.set_bypass_footswitch(sections, 1, 12) is False
    assert assign.set_bypass_footswitch(sections, 1, 1, on=1) is False
    assert sections == original
