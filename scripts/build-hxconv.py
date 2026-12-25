#!/usr/bin/env python3
"""Build tools/hxconv (the optional native .hlx converter) and place it beside the backend.

Run from the repository root:  python scripts/build-hxconv.py
The packaged app's bundle-backend.py calls the same build with its output folder.  cargo and network access are
needed on the build machine; the resulting binary is a normal dependency of the editor.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CRATE = REPO / "tools" / "hxconv"
DEFAULT_OUT = REPO / "backend" / "bin"


def name() -> str:
    return "hxconv.exe" if sys.platform == "win32" else "hxconv"


def build() -> Path:
    cargo = shutil.which("cargo")
    if not cargo:
        raise SystemExit("cargo was not found: install Rust to build tools/hxconv")
    subprocess.run([cargo, "build", "--release", "--manifest-path", str(CRATE / "Cargo.toml")], check=True)
    return CRATE / "target" / "release" / name()


def install(target: Path = DEFAULT_OUT) -> Path:
    source = build()
    target.mkdir(parents=True, exist_ok=True)
    destination = target / name()
    shutil.copy2(source, destination)
    return destination


if __name__ == "__main__":
    print(install())
