"""Native HX Edit ``.hlx`` <-> live ``l6-helix`` edit-buffer conversion.

The heavy lifting is hx-catalog (MIT, crmne/tonepush), an optional Rust helper built by
``scripts/build-hxconv.py`` and shipped as ``backend/bin/hxconv``.  Keeping it outside the Python process means the
normal Workbench works without Rust; a missing helper is a clear error rather than a failed import.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path


class HlxConvertError(Exception):
    pass


def executable() -> Path | None:
    override = os.environ.get('HX_EDIT_HXCONV')
    candidate = Path(override) if override else Path(__file__).resolve().parents[1] / 'bin' / (
        'hxconv.exe' if os.name == 'nt' else 'hxconv')
    return candidate if candidate.is_file() and os.access(candidate, os.X_OK) else None


def available() -> bool:
    return executable() is not None


def _run(args: list[str]) -> str:
    helper = executable()
    if helper is None:
        raise HlxConvertError('The native Helix .hlx converter is not installed (build tools/hxconv).')
    try:
        done = subprocess.run([str(helper), *args], capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.SubprocessError) as error:
        raise HlxConvertError(str(error)) from error
    if done.returncode != 0:
        message = (done.stderr or done.stdout or '').strip().splitlines()
        raise HlxConvertError(message[-1] if message else 'hxconv refused the file')
    return (done.stderr or '').strip()


def export_hlx(blob: bytes, name: str, resources: Path) -> bytes:
    """Turn the live edit-buffer blob into an HX Edit .hlx preset document."""
    with tempfile.TemporaryDirectory(prefix='hxconv-') as folder:
        source, target = Path(folder) / 'preset.blob', Path(folder) / 'preset.hlx'
        source.write_bytes(blob)
        _run(['export', str(source), str(target), name or 'HX Edit Unbound preset', str(resources)])
        return target.read_bytes()


def import_hlx(document: bytes, template_blob: bytes, resources: Path) -> bytes:
    """Write an .hlx chain into a copy of the live edit-buffer template (snapshots and endpoints stay from it).

    hxconv reports blocks or fields it could not import on stderr while still exiting successfully.  Refuse such a
    file here rather than put a silently incomplete chain into the edit buffer.
    """
    with tempfile.TemporaryDirectory(prefix='hxconv-') as folder:
        source, template, target = Path(folder) / 'preset.hlx', Path(folder) / 'template.blob', Path(folder) / 'out.blob'
        source.write_bytes(document)
        template.write_bytes(template_blob)
        notes = _run(['import', str(source), str(template), str(target), str(resources)])
        if notes:
            raise HlxConvertError(f'the .hlx has content hxconv could not import: {notes[:600]}')
        return target.read_bytes()
