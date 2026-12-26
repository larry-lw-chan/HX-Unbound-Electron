"""Read the msgpack files HX Edit 3.82 keeps in its res folder.

The catalog files end every string with a NUL; callers that want plain values use load(..., clean_strings=True).
Callers that keep the raw HX Edit keys (nam_catalog's patch tools) use load(...) without cleaning.
"""
from __future__ import annotations

import msgpack
from pathlib import Path


def clean(value):
    """Strip the trailing NULs from the strings in a decoded msgpack value, recursively."""
    if isinstance(value, dict):
        return {clean(key): clean(item) for key, item in value.items()}
    if isinstance(value, list):
        return [clean(item) for item in value]
    return value.rstrip('\0') if isinstance(value, str) else value


def load(path, *, clean_strings: bool = False):
    value = msgpack.unpackb(Path(path).read_bytes())
    return clean(value) if clean_strings else value
