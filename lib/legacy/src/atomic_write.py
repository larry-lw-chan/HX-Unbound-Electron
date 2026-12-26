"""Atomic whole-file replacements for the backend's small JSON and byte stores.

Every write goes to a temporary file in the destination's folder and is then moved into place, so a crash or a full
disk leaves the previous file intact instead of a half-written one.
"""
from __future__ import annotations

import json
import os
import tempfile
import time
from pathlib import Path


def write_bytes(path, data: bytes, *, retries: int = 0, retry_delay: float = 0.0):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=f'.{path.name}.', suffix='.tmp', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as file:
            file.write(data)
        for attempt in range(retries + 1):
            try:
                os.replace(temporary, path)
                temporary = None
                return
            except PermissionError:
                if attempt >= retries:
                    raise
                if retry_delay:
                    time.sleep(retry_delay)
    finally:
        if temporary is not None:
            try:
                os.unlink(temporary)
            except OSError:
                pass


def write_text(path, text: str, *, encoding: str = 'utf-8', retries: int = 0, retry_delay: float = 0.0):
    write_bytes(path, text.encode(encoding), retries=retries, retry_delay=retry_delay)


def write_json(path, value, *, indent: int = 2, sort_keys: bool = False, encoding: str = 'utf-8', retries: int = 0, retry_delay: float = 0.0):
    write_text(path, json.dumps(value, indent=indent, sort_keys=sort_keys) + '\n', encoding=encoding, retries=retries,
               retry_delay=retry_delay)
