"""Atomic replacement leaves the previous file intact and no temporary file behind after a failure."""
from pathlib import Path
from unittest import mock

import pytest

import atomic_write


def test_write_json_replaces_the_whole_file(tmp_path):
    folder = tmp_path / 'store'
    target = folder / 'store.json'
    atomic_write.write_json(target, {'old': 1})
    atomic_write.write_json(target, {'new': 2})
    assert target.read_text(encoding='utf-8') == '{\n  "new": 2\n}\n'
    assert [path.name for path in folder.iterdir()] == ['store.json']


def test_a_failed_replace_keeps_the_previous_file_and_removes_the_temporary(tmp_path):
    folder = tmp_path / 'store'
    target = folder / 'store.json'
    atomic_write.write_json(target, {'old': 1})
    before = target.read_bytes()
    with mock.patch.object(atomic_write.os, 'replace', side_effect=OSError('disk full')):
        with pytest.raises(OSError):
            atomic_write.write_json(target, {'new': 2})
    assert target.read_bytes() == before
    assert [path.name for path in folder.iterdir()] == ['store.json']
