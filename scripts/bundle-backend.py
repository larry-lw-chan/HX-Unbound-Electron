#!/usr/bin/env python3
"""Bundle the Workbench backend and its own Python runtime into frontend/build/backend.

The desktop app runs the same Python backend the macOS scripts run (backend/src: workbench_demo.py, focus_view.py, ...)
with a Python runtime of its own, so the packaged app is self-contained: no system Python, no pip, no browser.

Layout (frontend/src/main/services/paths.js and frontend/src/main/services/backend.js read the same paths under Contents/Resources/backend):

    frontend/build/backend/
      runtime/                 python-build-standalone (installed with uv): bin/python3.13 on macOS, python.exe on
                               Windows, and its lib/ or Lib/
      src/                     backend/src: the Python modules
      lib/nam/                 the 9 NAM converter files (nam2ir.py, its helpers and recips_table.json): the backend
                               looks in backend/lib/nam in a checkout and in lib/nam beside src/ in the bundle
      lib/hx-unbound-floor/    the HX Unbound Floor tool checkout (the helix-floor runtime, its LICENSE and NOTICE)
      art/                     the optional picture pack (backend/art), with --with-art
      manifest.json            what this bundle holds

The renderer (frontend/src/renderer) is packaged by Electron in the app asar, not with this Python bundle. Python
still reads its pictures and metadata; the Electron app passes their unpacked path in HX_EDIT_UNBOUND_RENDERER.

Usage:
    python3 scripts/bundle-backend.py                  # everything for this machine
    python3 scripts/bundle-backend.py --skip-runtime   # app files only (no uv, no network)
"""

from __future__ import annotations

import argparse
import datetime
import json
import platform
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
FRONTEND = REPO / "frontend"
BACKEND = REPO / "backend"
BUNDLE_OUTPUT = FRONTEND / "build" / "backend"

# The Python runtime the app carries (python-build-standalone, installed with uv).
PYTHON_VERSION = "3.13.7"
# What workbench_demo.py imports beyond the standard library. pyusb drives the live Workbench over USB.
RUNTIME_PACKAGES = ("msgpack==1.2.4", "pillow", "pyusb==1.3.1", "numpy", "sounddevice==0.5.6", "soundfile==0.14.0",
                    "libusb-package==1.0.30.1")
# The Windows bundle needs the same packages as macOS (the list is kept separately for its installer check).
WINDOWS_RUNTIME_PACKAGES = ("msgpack==1.2.4", "pillow", "pyusb==1.3.1", "numpy", "sounddevice==0.5.6",
                            "soundfile==0.14.0", "libusb-package==1.0.30.1")
# The converter tools the app's entry points use.
CONVERTER_FILES = (
    "LICENSE", "nam2ir.py", "hx_ctl.py", "hx_dfu_reboot.py",
    "nam_lite.py", "nam_pack.py", "sasm.py", "ssim.py", "recips_table.json",
)
CONVERTER_DIR = BACKEND / "lib" / "nam"
FLOOR_TOOLS = BACKEND / "lib" / "hx-unbound-floor"      # the git submodule; floor_send looks beside the backend
FLOOR_TOOL_FILES = ("LICENSE", "NOTICE")
MANAGED = ("src", "ui", "platform", "lib", "runtime", "art", "bin")   # ui: clean an older bundle's page copy
IGNORE = shutil.ignore_patterns("build", "legacy", "__pycache__", "*.pyc", "*.pyo", "*.exe", "*.dll", "*.pdb", ".DS_Store")


def default_arch() -> str:
    return "arm64" if platform.machine().lower() in {"arm64", "aarch64"} else "x64"


def say(text: str) -> None:
    print(f"  {text}", flush=True)


def warn(text: str) -> None:
    print(f"  !! {text}", file=sys.stderr, flush=True)


def run(*command, **options):
    say("+ " + " ".join(str(part) for part in command))
    return subprocess.run(command, check=True, **options)


def clean(output: Path) -> None:
    for name in MANAGED:
        target = output / name
        if target.is_dir():
            shutil.rmtree(target)
        elif target.exists():
            target.unlink()


def copy_app(output: Path) -> Path:
    source = BACKEND / "src"
    if not (source / "workbench_demo.py").is_file():
        raise SystemExit(f"backend/src was not found under {REPO}.")
    target = output / "src"
    shutil.copytree(source, target, ignore=IGNORE)
    say(f"app: {target}")
    return target


def copy_converter(output: Path) -> list[str]:
    source = CONVERTER_DIR
    missing = [name for name in CONVERTER_FILES if not (source / name).is_file()]
    if missing:
        raise SystemExit(f"the converter files are missing from {source}: {', '.join(missing)}")
    target = output / "lib" / "nam"
    target.mkdir(parents=True, exist_ok=True)
    for name in CONVERTER_FILES:
        shutil.copy2(source / name, target / name)
    say(f"converter: {len(CONVERTER_FILES)} files from {source}")
    return list(CONVERTER_FILES)


def copy_floor_tools(output: Path) -> str:
    """Copy the HX Unbound Floor checkout (the git submodule) into lib/hx-unbound-floor.

    The Floor look / Art packs window runs its helix-floor/floor/auto/floor_look.py. A checkout that did not initialise
    the submodule has no tools: fail the build rather than ship an Art packs page that cannot send."""
    source = FLOOR_TOOLS
    if not (source / "helix-floor" / "floor" / "auto" / "floor_look.py").is_file():
        raise SystemExit(f"the hx-unbound-floor submodule is missing from {source}; run: git submodule update --init")
    target = output / "lib" / "hx-unbound-floor"
    target.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source / "helix-floor", target / "helix-floor", ignore=IGNORE)
    for name in FLOOR_TOOL_FILES:
        if (source / name).is_file():
            shutil.copy2(source / name, target / name)
    say(f"Floor tools: {target}")
    return "lib/hx-unbound-floor"


def copy_hxconv(output: Path) -> bool:
    """Build the optional HX Edit .hlx converter beside the backend (cargo is needed on the build machine)."""
    if not shutil.which("cargo"):
        warn("cargo was not found: the native .hlx converter is not included")
        return False
    run(sys.executable, str(REPO / "scripts" / "build-hxconv.py"))
    source = BACKEND / "bin" / ("hxconv.exe" if sys.platform == "win32" else "hxconv")
    if not source.is_file():
        warn("hxconv was built but the binary was not found; the native .hlx converter is not included")
        return False
    target = output / "bin" / source.name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)
    say(f"hxconv: {target}")
    return True

def install_runtime(output: Path, arch: str) -> Path:
    uv = shutil.which("uv")
    if not uv:
        raise SystemExit("uv was not found: it installs the self-contained Python runtime.\n"
                         "Install it (curl -LsSf https://astral.sh/uv/install.sh | sh) or pass --skip-runtime to bundle\n"
                         "the app files only (the app then runs on a Python already in the checkout or on PATH).")
    if sys.platform not in ("darwin", "win32"):
        raise SystemExit("bundle-backend.py builds a macOS or Windows runtime; use --skip-runtime on other systems.")
    host = "arm64" if default_arch() == "arm64" else "x64"
    if arch != host:
        raise SystemExit(f"uv installs a runtime for this machine ({host}); build the {arch} app on a {arch} machine.")
    if sys.platform == "win32" and host != "x64":
        raise SystemExit("The Windows build is x64 only (electron-builder --win --x64).")
    cache = FRONTEND / ".cache" / "python"
    cache.mkdir(parents=True, exist_ok=True)
    run(uv, "python", "install", PYTHON_VERSION, "--install-dir", str(cache))
    if sys.platform == "win32":
        return _install_windows_runtime(output, cache)
    machine = "aarch64" if host == "arm64" else "x86_64"
    source = cache / f"cpython-{PYTHON_VERSION}-macos-{machine}-none"
    if not source.is_dir():
        raise SystemExit(f"The uv runtime was not found at {source}.")
    runtime = output / "runtime"
    (runtime / "bin").mkdir(parents=True, exist_ok=True)
    binary = next(path for path in sorted(source.glob("bin/python3*")) if path.is_file() and not path.is_symlink())
    shutil.copy2(binary, runtime / "bin")
    shutil.copytree(source / "lib", runtime / "lib", symlinks=True)
    python = runtime / "bin" / binary.name
    for package in RUNTIME_PACKAGES:
        try:
            run(python, "-m", "pip", "install", "--disable-pip-version-check", "--only-binary=:all:", "--retries", "0",
                "--no-compile", "--break-system-packages", package)
        except subprocess.CalledProcessError:
            if package.startswith(("msgpack", "pillow")):
                raise
            warn(f"{package} could not be installed; the live Workbench over USB may not start.")
    run(python, "-c", "import msgpack, PIL")
    say(f"runtime: {python} (Python {PYTHON_VERSION}, {arch})")
    return python


def _install_windows_runtime(output: Path, cache: Path) -> Path:
    """uv's Windows Python (python.exe, python313.dll, DLLs/, Lib/) as the app's own runtime, with the Workbench's
    packages. The Windows bundle is x64: uv's install folder is cpython-<version>-windows-x86_64-none."""
    source = cache / f"cpython-{PYTHON_VERSION}-windows-x86_64-none"
    if not source.is_dir():
        source = next((path for path in sorted(cache.iterdir())
                       if path.is_dir() and path.name.startswith(f"cpython-{PYTHON_VERSION}-windows-")), None)
    if source is None:
        raise SystemExit(f"The uv Windows runtime was not found under {cache}.")
    runtime = output / "runtime"
    shutil.copytree(source, runtime, symlinks=True)
    python = runtime / "python.exe"
    if not python.is_file():
        raise SystemExit(f"The uv Windows runtime has no python.exe ({source}).")
    for package in WINDOWS_RUNTIME_PACKAGES:
        try:
            run(python, "-m", "pip", "install", "--disable-pip-version-check", "--only-binary=:all:", "--retries", "0",
                "--no-compile", package)
        except subprocess.CalledProcessError:
            if package.startswith(("msgpack", "pillow")):
                raise
            warn(f"{package} could not be installed; the live Workbench over USB may not start.")
    run(python, "-c", "import msgpack, PIL, usb, libusb_package")
    say(f"runtime: {python} (Python {PYTHON_VERSION}, x64)")
    return python


def copy_art(output: Path) -> bool:
    art = BACKEND / "art"
    if not art.is_dir():
        warn(f"no picture pack at {art}; --with-art skipped.")
        return False
    shutil.copytree(art, output / "art", ignore=IGNORE)
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, default=BUNDLE_OUTPUT,
                        help="bundle folder (default: frontend/build/backend)")
    parser.add_argument("--arch", choices=("arm64", "x64"), default=default_arch(), help="architecture of the app")
    parser.add_argument("--skip-runtime", action="store_true",
                        help="do not bundle a Python runtime (the app then uses a Python already present)")
    parser.add_argument("--with-art", action="store_true", help="also copy the optional picture pack (backend/art)")
    args = parser.parse_args(argv)

    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    clean(output)
    copy_app(output)
    converter = copy_converter(output)
    floor_tools = copy_floor_tools(output)
    hxconv = copy_hxconv(output)
    runtime = None if args.skip_runtime else install_runtime(output, args.arch)
    art = copy_art(output) if args.with_art else False
    manifest = {
        "app": json.loads((FRONTEND / "package.json").read_text(encoding="utf-8"))["version"],
        "builtAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "platform": sys.platform,
        "arch": args.arch,
        "runtime": str(runtime.relative_to(output)) if runtime else None,
        "python": PYTHON_VERSION if runtime else None,
        "converter": converter,
        "floorTools": floor_tools,
        "hxconv": hxconv,
        "art": art,
    }
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    say(f"bundle: {output}")
    say(f"manifest: runtime={manifest['runtime']} art={art}")
    if not runtime:
        print("No Python runtime was bundled (--skip-runtime): the app will use a Python already on this system.",
              flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
