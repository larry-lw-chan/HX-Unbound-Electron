"""The optional hxconv helper: HX Edit .hlx export and live edit plans, against a real captured hx-proto fixture.

The fixture is hx-proto 0.12.1's `tests/preset.bin` (MIT, crmne/tonepush).  Tests skip where the helper has not been
built or HX Edit's catalog is not installed; the helper is built by scripts/build-hxconv.py.
"""
import json
from pathlib import Path

import pytest

import helix_blob
import hlx_convert
from demo_session import find_resources


FIXTURE = Path(__file__).parent / 'fixtures' / 'hx_proto_preset.bin'


def blocks(blob):
    _magic, sections = helix_blob.decode(blob)
    found = []
    for dsp in helix_blob.SECTION_DSP:
        if not isinstance(sections.get(dsp), dict):
            continue
        found += [(dsp, helix_blob.block_model(entry)) for entry in helix_blob.grid(sections, dsp)
                  if helix_blob.is_block(entry)]
    return found


def test_hxconv_round_trips_a_real_capture_when_it_is_built():
    if not hlx_convert.available():
        pytest.skip('hxconv has not been built')
    resources = find_resources()
    if resources is None:
        pytest.skip('HX Edit 3.82 resources are not installed')
    original = FIXTURE.read_bytes()
    document = hlx_convert.export_hlx(original, 'Fixture', resources)
    assert document.startswith(b'{\n  "data"') and b'"schema": "L6Preset"' in document
    envelope = json.loads(document)
    assert 'meta' not in envelope
    assert envelope['data']['device'] == 0x210001
    assert envelope['data']['device_version'] == 0
    plan = hlx_convert.plan_hlx(document, original, resources)
    assert [step['block'] for step in plan['steps']] == [1, 2, 3, 4, 5, 6]
    assert [step['model'] for step in plan['steps']] == [model for _dsp, model in blocks(original)]
    assert any(param['kind'] == 'bool' for step in plan['steps'] for param in step['params'])
    assert any('paired cab' in item for item in plan['warnings'])
    empty = (Path(resources) / 'empty_preset.hlx').read_bytes()
    assert hlx_convert.plan_hlx(empty, original, resources)['steps'] == []
    broken = json.loads(document)
    broken['data']['tone']['dsp0']['block0']['@model'] = 'NoSuchModel'
    assert hlx_convert.plan_hlx(json.dumps(broken).encode(), original, resources)['skipped']


def test_hxconv_refuses_cleanly_when_the_helper_is_missing(monkeypatch):
    monkeypatch.setattr(hlx_convert, 'executable', lambda: None)
    with pytest.raises(hlx_convert.HlxConvertError):
        hlx_convert.export_hlx(b'', 'Name', Path('/not/used'))
