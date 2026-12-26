"""Shared page-state and request plumbing for the Workbench's demo and live sessions."""
from __future__ import annotations

import copy
from collections import deque
import threading
from typing import Any

import focus_view
import workbench


class _MemoryLibrary:
    def __init__(self, entries: dict, pictures: str | None = None):
        self._entries = entries
        self.pictures = pictures

    def entries(self):
        return self._entries


def _defaults(model: dict) -> dict:
    return {param["id"]: param.get("default", 0)
            for param in model.get("params", []) if isinstance(param, dict) and param.get("id")}


class SessionBase:
    """The page's shared state and request plumbing; each session adds its own source and writes.

    The demo and USB sessions have different sources of truth, but they return the same page shape, select blocks
    the same way, and use the same DSP and snapshot records. Keeping those pieces here means LiveSession no longer
    inherits the in-memory demo session's action handlers.
    """

    def __init__(self, catalog: dict):
        self.catalog = catalog
        self._ensure_nam_models()
        self.state: dict | None = None
        self.demo_settings = {}
        self.demo_pictures: dict[str, str] = {}
        self.demo_nam_bytes: dict[str, bytes] = {}
        self.demo_library_entries: dict[str, dict] = {}
        self.tone_preview = None
        self.look = focus_view.look_view(self.demo_settings)
        self.snapshot_values: list[dict] = []
        self._undo: list[tuple[dict, list[dict], dict]] = []
        self._redo: list[tuple[dict, list[dict], dict]] = []
        self._gesture = None
        self.demo_assignments: dict[str, dict] = {}
        self.native_original: dict[str, Any] | None = None
        self.native_wrapper: dict[str, Any] | None = None
        self._lock = threading.RLock()
        # Messages a worker thread has for the page (Levels progress, a library conversion, an optimizer job,
        # the TONE3000 sign-in). The page polls through the ordinary ask channel, so Electron needs no second
        # transport for a background result.
        self._events = deque()
        self._events_lock = threading.Lock()

    def _handle(self, request: object) -> list[dict]:
        """The actions both sessions share; a subclass handles its own actions and calls this for the rest."""
        if not isinstance(request, dict) or not isinstance(request.get("name"), str):
            return self._notice("Invalid request.")
        name, value = request["name"], request.get("value")
        if name == "select":
            block = self._find_block(value, chain_only=True)
            if block is None:
                return self._notice("The block is not in this session's preset.")
            self.state["selected"] = {"dsp": block["dsp"], "id": block["id"]}
            self._sync_selected()
            return self._messages()
        if name == "menu":
            if value == "focus":
                return [{"type": "demoNavigate", "href": "/focus"}]
            return self._notice("This action is not available in this session.")
        if name == "exit":
            return [{"type": "demoNavigate", "href": "/"}]
        if name == "look":
            return self._change_look(value)
        if name == "poll":
            return self.poll_messages()
        return self._notice("This action is not available in this session.")

    def push(self, *messages) -> None:
        """Queue messages for the page's next poll (safe from a worker thread)."""
        with self._events_lock:
            for message in messages:
                if isinstance(message, dict):
                    self._events.append(message)

    def poll_messages(self) -> list[dict]:
        with self._events_lock:
            messages = list(self._events)
            self._events.clear()
        return messages

    def _ensure_nam_models(self):
        models = self.catalog.setdefault("models", {})
        loads = self.catalog.setdefault("loads", {})
        amp = next((model for model in models.values() if model.get("key") == "amp"), None)
        names = {"HD2_AmpNAMLite": "NAM A2 Lite", "HD2_AmpNAMPedal": "NAM Pedal",
                 "HD2_AmpNAMLite16": "NAM Lite 16", "HD2_AmpNAMLite14": "NAM Lite 14"}
        costs = {"HD2_AmpNAMLite": 36.0, "HD2_AmpNAMPedal": 7.5,
                 "HD2_AmpNAMLite16": 28.0, "HD2_AmpNAMLite14": 25.75}
        for symbol in self.catalog.get("nam", []):
            if symbol not in models and amp is not None:
                model = copy.deepcopy(amp)
                model.update(name=names.get(symbol, "NAM capture"), category="NAM", key="amp",
                             tint=list(focus_view.NAM_TINT), bypass=True)
                models[symbol] = model
            if symbol not in loads and symbol in costs:
                loads[symbol] = costs[symbol]

    def boot_messages(self) -> list[dict]:
        return [{"type": "catalog", "catalog": self.catalog},
                {"type": "dspCosts", "costs": {}},
                {"type": "state", "state": copy.deepcopy(self.state)},
            {"type": "dsp", "dsp": self._dsp_state()},
                {"type": "look", "look": copy.deepcopy(self.look)},
                {"type": "library", "library": self._library_view()},
                {"type": "options", "options": {"layout": "stage"}},
                {"type": "shown", "shown": True}]

    def handle(self, request: object) -> list[dict]:
        with self._lock:
            return self._handle(request)

    def _find_block(self, value: object, chain_only: bool = True) -> dict | None:
        if not isinstance(value, dict):
            return None
        dsp, ident = value.get("dsp"), value.get("id")
        return next((block for block in self.state["blocks"]
                     if block.get("dsp") == dsp and block.get("id") == ident
                     and (not chain_only or str(block.get("id", "")).startswith("block"))), None)

    def _stereo_figure(self, symbol: object, stereo: object) -> float:
        """What a model costs as a block: its own figure (loads), or for a stereo version its load_stereo."""
        loads = self.catalog.get("loads", {})
        figure = self.catalog.get("loadsStereo", {}).get(symbol) if stereo is True else None
        return float(figure if figure is not None else loads.get(symbol, 0.0))

    def _library_view(self) -> dict:
        view = workbench.library_view(_MemoryLibrary(self.demo_library_entries))
        view["pictures"].update(self.demo_pictures)
        if self.demo_pictures:
            view["groups"].insert(0, {"label": "Demo pictures", "ids": list(self.demo_pictures)[::-1], "uploaded": True})
        return view

    def _change_look(self, value: object) -> list[dict]:
        changed = focus_view.look_change(self.demo_settings, value, self.state.get("preset"),
                                         self.catalog.get("scenes", {}), self.catalog.get("pictures", {}),
                                         self.catalog.get("models", {}))
        if not changed:
            return self._notice("That scene change is not available for this preset.")
        self.demo_settings.update(changed)
        self.look = focus_view.look_view(self.demo_settings)
        return [{"type": "look", "look": copy.deepcopy(self.look)}]

    @staticmethod
    def _identity(block: dict) -> str:
        return f"{block['dsp']}:{block['id']}"

    def _record(self, block: dict, snapshot: int | None = None) -> dict:
        index = self.state.get("snapshot", 0) if snapshot is None else snapshot
        identity = self._identity(block)
        return self.snapshot_values[index].setdefault(identity, {"enabled": block.get("enabled", True), "values": _defaults(self.catalog.get("models", {}).get(block.get("model"), {}))})

    def _sync_selected(self):
        selected = self.state.get("selected")
        block = self._find_block(selected, chain_only=False) if isinstance(selected, dict) else None
        if block is None:
            self.state["selected"], self.state["values"], self.state["assign"] = None, {}, None
            return
        record = self._record(block)
        block["enabled"] = record["enabled"]
        self.state["values"] = copy.deepcopy(record["values"])
        model = self.catalog.get("models", {}).get(block["model"], {})
        saved = self.demo_assignments.get(self._identity(block), {})
        controls = {param["id"]: {"controller": 19, "min": 0.0, "max": 1.0, "cc": 0}
                for param in model.get("params", []) if param.get("id")}
        controls.update({key: copy.deepcopy(item) for key, item in saved.get("controls", {}).items() if key in controls})
        snapshots = []
        for index in range(len(self.state["snapshots"])):
            value = self._record(block, index)
            snapshots.append({"on": value["enabled"], "values": copy.deepcopy(value["values"])})
        footswitch = {"index": None, "color": 0, "label": "", "momentary": False, "enabled": True, "cc": 0}
        footswitch.update(copy.deepcopy(saved.get("footswitch", {})))
        self.state["assign"] = {"dsp": block["dsp"], "id": block["id"], "controls": controls,
                     "footswitch": footswitch,
                                 "snapshots": snapshots}
        self.demo_assignments[self._identity(block)] = copy.deepcopy(self.state["assign"])

    def _dsp_cost(self, dsp: int, extra: dict | None = None, moving: dict | None = None,
                  exclude: dict | None = None) -> float:
        total = 0.0
        for block in self.state["blocks"]:
            if not str(block.get("id", "")).startswith("block") or block is moving or block is exclude or block["dsp"] != dsp:
                continue
            total += self._stereo_figure(block.get("model"), block.get("stereo"))
        if extra is not None:
            total += self._stereo_figure(extra.get("model"), extra.get("stereo"))
        if moving is not None:
            total += self._stereo_figure(moving.get("model"), moving.get("stereo"))
        return total

    def _dsp_state(self) -> list[dict]:
        # (to one decimal, as the Floor's own meter reads: 43.7 of 75, not the sum of the models' float figures)
        return [{"used": round(self._dsp_cost(dsp), 1), "budget": 75, "level": "over" if self._dsp_cost(dsp) > 75 else ""}
                for dsp in (0, 1)]

    def _messages(self) -> list[dict]:
        self.state["topology"] = [self._topology_word(dsp) for dsp in (0, 1)]
        return [{"type": "state", "state": copy.deepcopy(self.state)}, {"type": "dsp", "dsp": self._dsp_state()}]

    @staticmethod
    def _notice(text: str) -> list[dict]:
        return [{"type": "notice", "text": text}]
