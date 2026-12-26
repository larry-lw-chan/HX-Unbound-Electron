"""HX Edit model metadata used by the pure-Python HLX converter.

The converter needs three facts from HX Edit's resources: the firmware symbol
table (Helix.sym), each model's parameter ranges and kinds (the .models files),
and the category that decides a block's engine tag.
"""
from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
import struct


MODEL_FILES = (
    "amp.models", "cab.models", "cabmicirs.models", "cabmicirswithpan.models", "compressor.models",
    "delay.models", "distortion.models", "eq.models", "filter.models", "fixed.models", "gate.models",
    "io.models", "modulation.models", "pitch-synth.models", "preamp.models", "reverb.models",
    "sendreturn.models", "volumepan.models", "wah.models",
)


class CatalogError(ValueError):
    """HX Edit's catalog resources are missing or malformed."""


def _f32(value):
    return struct.unpack("f", struct.pack("f", float(value)))[0]


def _number(value):
    """A JSON number or boolean as a 32-bit float, the width the protocol uses."""
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            return _f32(value)
        except (OverflowError, struct.error):
            return None
    return None


@dataclass(frozen=True)
class Param:
    id: str
    name: str
    kind: str                 # 'bool' (Switch), 'int' (Enum), or 'float'
    minimum: float
    maximum: float
    default: float

    def accepts(self, value):
        return value == value and value not in (float("inf"), float("-inf")) \
            and self.minimum <= value <= self.maximum


@dataclass(frozen=True)
class Model:
    id: str
    name: str
    params: tuple
    by_id: dict


@dataclass(frozen=True)
class Symbol:
    number: int
    symbol: str
    parameters: tuple
    model: str | None


def _read(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise CatalogError(f"could not read {path}: {error}") from error


class Catalog:
    """What HX Edit's local resources say about models and firmware symbols."""

    def __init__(self, resources):
        self.resources = Path(resources)
        models = {}
        for name in MODEL_FILES:
            path = self.resources / name
            if not path.exists():
                continue
            for raw in _read(path):
                if not isinstance(raw, dict) or not isinstance(raw.get("symbolicID"), str) \
                        or not raw["symbolicID"]:
                    continue
                params = []
                for item in raw.get("params") or []:
                    if not isinstance(item, dict) or not isinstance(item.get("symbolicID"), str) \
                            or not item["symbolicID"]:
                        continue
                    kind_code = _number(item.get("valueType"))
                    if kind_code is None or kind_code != int(kind_code) or not 0 <= kind_code <= 3:
                        continue
                    if int(kind_code) == 3:                 # text: no numeric range in the resources
                        low, high, default = 0.0, 1.0, 0.0
                    else:
                        low, high, default = (_number(item.get(key)) for key in ("min", "max", "default"))
                        if low is None or high is None or default is None:
                            continue
                    kind = {0: "int", 2: "bool"}.get(int(kind_code), "float")
                    params.append(Param(str(item["symbolicID"]), str(item.get("name") or item["symbolicID"]),
                                        kind, low, high, default))
                by_id = {}
                for param in params:
                    by_id.setdefault(param.id, param)
                models[raw["symbolicID"]] = Model(raw["symbolicID"], str(raw.get("name") or ""),
                                                  tuple(params), by_id)

        categories = _read(self.resources / "HX_ModelCatalog.json")
        if not isinstance(categories, dict) or not isinstance(categories.get("categories"), list):
            raise CatalogError("HX_ModelCatalog.json has no categories")
        by_category = {}
        for category in categories["categories"]:
            if not isinstance(category, dict) or not isinstance(category.get("name"), str):
                continue
            ids = [entry.get("id") for entry in category.get("models") or [] if isinstance(entry, dict)]
            for shelf in category.get("subcategories") or []:
                if isinstance(shelf, dict):
                    ids += [entry.get("id") for entry in shelf.get("models") or []
                            if isinstance(entry, dict)]
            for model_id in ids:
                if isinstance(model_id, str) and model_id:
                    by_category.setdefault(model_id, category["name"])
        self._categories = by_category

        raw_symbols = _read(self.resources / "Helix.sym")
        if not isinstance(raw_symbols, list) or not raw_symbols:
            raise CatalogError("Helix.sym has no symbols")
        symbols = []
        for number, raw in enumerate(raw_symbols):
            if not isinstance(raw, dict) or not isinstance(raw.get("symbol"), str) or not raw["symbol"]:
                raise CatalogError(f"symbol {number} in Helix.sym has no name")
            name = raw["symbol"]
            model = None
            for candidate in (name, name[:-4] if name.endswith("Mono") else None,
                              name[:-6] if name.endswith("Stereo") else None):
                if candidate and candidate in models:
                    model = candidate
                    break
            parameters = tuple(str(value) for value in raw.get("parameters") or [])
            symbols.append(Symbol(number, name, parameters, model))
        self.models = models
        self.symbols = tuple(symbols)

    def symbol(self, number):
        return self.symbols[number] if isinstance(number, int) and not isinstance(number, bool) \
            and 0 <= number < len(self.symbols) else None

    def model_for_number(self, number):
        symbol = self.symbol(number)
        return self.models.get(symbol.model) if symbol and symbol.model else None

    def param(self, model_number, index):
        symbol = self.symbol(model_number)
        if symbol is None or index < 0 or index >= len(symbol.parameters) or not symbol.model:
            return None
        model = self.models.get(symbol.model)
        return model.by_id.get(symbol.parameters[index]) if model else None

    def default_of(self, model_number, name):
        model = self.model_for_number(model_number)
        param = model.by_id.get(name) if model else None
        return param.default if param else 0.0

    def resolve(self, name, node):
        """The firmware symbol a .hlx @model names, using @stereo or its parameter keys to disambiguate."""
        candidates = [symbol for symbol in self.symbols if symbol.symbol == name or symbol.model == name]
        if not candidates:
            return None
        if len(candidates) == 1:
            return candidates[0]
        wants_stereo = node.get("@stereo") if isinstance(node.get("@stereo"), bool) else False
        if any(symbol.symbol.endswith("Stereo") for symbol in candidates):
            exact = next((symbol for symbol in candidates if symbol.symbol.endswith("Stereo") == wants_stereo),
                         None)
            if exact is not None:
                return exact

        def rank(symbol):
            hits = sum(1 for name in symbol.parameters if name in node)
            return -hits, len(symbol.parameters) - hits, symbol.number

        return min(candidates, key=rank)

    def category_of(self, model_id):
        return self._categories.get(model_id, "")

    def type_tag(self, model_number, has_cab):
        model = self.model_for_number(model_number)
        if model is None:
            return None
        if model.name == "3 Note Generator":
            return 23
        if model.name.startswith("Send"):
            return 25
        category = self.category_of(model.id)
        if category in ("Amp", "Preamp"):
            return 18 if has_cab else 17
        if category == "Cab":
            return 16 if has_cab else 15
        return {"Delay": 8, "Reverb": 8, "Send/Return": 9, "Looper": 22,
                "Split": 0, "Merge": 0}.get(category, 1)

    def value_count_2(self, model_number, count):
        model = self.model_for_number(model_number)
        if model is None:
            return None
        if model.name.startswith("Send"):
            return count
        return count - (self.category_of(model.id) in ("Cab", "Delay", "Reverb", "Send/Return"))
