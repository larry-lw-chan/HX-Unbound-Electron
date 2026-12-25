"""HX Edit ``.hlx`` export and live edit-plan conversion for the ``l6-helix`` edit buffer.

The heavy lifting is hx-catalog (MIT, crmne/tonepush), an optional Rust helper built by
``scripts/build-hxconv.py`` and shipped as ``backend/bin/hxconv``.  Keeping it outside the Python process means the
normal Workbench works without Rust; a missing helper is a clear error rather than a failed import.  The import is
an edit plan applied through the unit's own commands: hx-catalog's rebuilt blobs are not accepted by the pedal.
"""
from __future__ import annotations

import json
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


def plan_hlx(document: bytes, template_blob: bytes, resources: Path) -> dict:
    """Translate an .hlx into the model/parameter edits the live session applies through the edit commands."""
    with tempfile.TemporaryDirectory(prefix='hxconv-') as folder:
        source, template, target = Path(folder) / 'preset.hlx', Path(folder) / 'template.blob', Path(folder) / 'plan.json'
        source.write_bytes(document)
        template.write_bytes(template_blob)
        _run(['plan', str(source), str(template), str(target), str(resources)])
        try:
            found = json.loads(target.read_text(encoding='utf-8'))
        except (OSError, ValueError) as error:
            raise HlxConvertError(f'the .hlx plan could not be read: {error}') from error
        return found if isinstance(found, dict) else {}
