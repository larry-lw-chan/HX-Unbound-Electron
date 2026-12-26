"""Live User-IR slots, the NAM library wired to them, and the preview/install actions.

The editor protocol can list, read, upload and clear the unit's 128 User IR slots without HX Edit.  This module keeps
that inventory, merges it into the Workbench's state, and implements the actions the existing library page already
asks for.  Slot numbers on the wire are zero-based; the page and the rest of this module use the one-based numbers the
Floor shows.
"""
from __future__ import annotations

import copy
import json
import re
import threading

import floor_firmware
import floor_inventory
import helix_blob
import ir_wav
import nam_convert
import nam_library

PREVIEW_PREFIX = '~HXUB '
PREVIEW_SLOT = 128
VERSION_MODELS = {'pedal': 'HD2_AmpNAMPedal', 'light16': 'HD2_AmpNAMLite16', 'light14': 'HD2_AmpNAMLite14'}


class SlotError(Exception):
    pass


def _preview_name(name):
    """A plain ASCII name the unit stores, long enough to be recognisable and always marked as ours."""
    text = nam_convert.ascii_name(str(name or 'Preview')).replace('~', '-')
    return (PREVIEW_PREFIX + text)[:31].rstrip(' .') or PREVIEW_PREFIX.strip()


class LiveSlots:
    def __init__(self, session, backend):
        self.session = session
        self.backend = backend
        self.library = backend.library
        self.editor = session.editor
        self._lock = threading.RLock()
        self._epoch = 0
        self.names = {}            # one-based slot -> name on the Floor (128 included)
        self.content = {}          # one-based slot -> content id (1..127)
        self.synced = False
        self._preview = None       # {dsp, id, slot, name}
        self._pending = None       # ('load'|'preview', identity)
        self._busy = False
        self._error = ''
        self._listen_source = ''
        self.page = ''
        self.prefs = {'levels': {}}
        try:
            found = json.loads((self.library.folder.parent / 'workbench-prefs.json').read_text(encoding='utf-8'))
            if isinstance(found, dict) and isinstance(found.get('levels'), dict):
                self.prefs = {'levels': found['levels']}
        except (OSError, ValueError):
            pass

    # ---- inventory ----------------------------------------------------------------------------
    def sync(self):
        """Read the unit's IR list and content ids; update the library's slot inventory."""
        with self._lock:
            self.backend.quick_index()
            try:
                listed = self.editor.ir_slots()
            except Exception as error:
                self._error = str(error)
                return False
            names = {slot + 1: str(name) for slot, name in listed}
            content = {}
            for slot in sorted(names):
                if slot == 128:
                    continue
                try:
                    found = self.editor.read_ir(slot - 1)
                    if not found:
                        continue
                    name, samples = found
                    names[slot] = name
                    raw = ir_wav.wav_from_samples(samples)
                    content[slot] = floor_inventory.inspect_payload(raw)['contentId']
                except Exception as error:
                    self._error = str(error)
            self.names, self.content = names, content
            self._epoch += 1
            try:
                self.library.set_slot_inventory({
                    'epoch': self._epoch, 'state': 'verified',
                    'entries': [[slot, ident] for slot, ident in content.items() if slot < 128],
                    'remembered': [],
                })
            except Exception as error:
                self._error = str(error)
            self.synced = True
            self._error = ''
            return True

    def prime_done(self):
        """A library conversion finished: match the slots again, now that the capture payloads are indexed."""
        with self.session._lock:
            if self.sync():
                self.apply_state()
                self.session.push({'type': 'state', 'state': copy.deepcopy(self.session.state)},
                                  *self.backend.messages())

    def sync_async(self):
        def work():
            with self.session._lock:
                before = self.session.state
                if self.sync():
                    self.apply_state()
                    self.session.push({'type': 'state', 'state': copy.deepcopy(self.session.state)}, *self.backend.messages())
        threading.Thread(target=work, daemon=True).start()

    # ---- what the page's library/slot views read ---------------------------------------------
    def state_fields(self):
        entries = self.library.entries()
        captures, versions, used = [], [], set()
        for identity, entry in entries.items():
            row = nam_library.library_row(identity, entry, self.library.pictures)
            for slot in entry.get('irSlots') or []:
                if not isinstance(slot, int) or slot < 1 or slot > 127:
                    continue
                captures.append({'slot': slot, 'id': identity, 'name': entry.get('name', ''),
                                 'gear': entry.get('gear', ''), 'icon': row.get('icon', '')})
                used.add(slot)
            for key, slots in (entry.get('versionSlots') or {}).items():
                if key not in nam_library.VERSIONS:
                    continue
                for slot in slots or []:
                    if not isinstance(slot, int) or slot < 1 or slot > 127:
                        continue
                    versions.append({'slot': slot, 'id': f'{identity}:{key}',
                                     'name': entry.get('name', '') + ' (' + nam_library.VERSIONS[key][0] + ')',
                                     'gear': entry.get('gear', ''), 'icon': row.get('icon', '')})
                    used.add(slot)
        irs = [{'slot': slot, 'name': name} for slot, name in sorted(self.names.items())
               if slot < 128 and slot not in used]
        return {'captures': captures, 'irs': irs, 'versionCaptures': versions,
                'otherCaptures': [], 'slot128': ({'name': self.names[128]} if 128 in self.names else None)}

    def apply_state(self):
        if self.session.state is not None:
            self.session.state.update(self.state_fields())

    def _selected(self):
        state = self.session.state or {}
        selected = state.get('selected')
        if not isinstance(selected, dict):
            return None
        return self.session._find_block(selected)

    def slots(self):
        """The live IR slot memory in floor_send's [[slot, name, contentId], ...] shape."""
        return [[slot, self.names.get(slot, ''), self.content.get(slot)]
                for slot in sorted(self.names)]

    def _state_message(self):
        return [{'type': 'state', 'state': copy.deepcopy(self.session.state)}]

    def _can_put(self):
        block = self._selected()
        if block is None or not str(block.get('id', '')).startswith('block'):
            return False
        return (self.session.catalog.get('models', {}).get(block.get('model')) or {}).get('key') in ('amp', 'preamp')

    def _can_audition(self):
        block = self._selected()
        return bool(block and block.get('model') in
                    ('HD2_AmpNAMLite', 'HD2_AmpNAMPedal', 'HD2_AmpNAMLite16', 'HD2_AmpNAMLite14'))

    def _firmware(self):
        try:
            found = floor_firmware.from_identity(getattr(self.session, 'identity', None))
            return found or floor_firmware.profile()
        except Exception:
            return floor_firmware.FloorFirmware()

    def _selected_version(self, block):
        if not block:
            return None
        slot = block.get('slot')
        model = block.get('model')
        for version, symbol in VERSION_MODELS.items():
            if model == symbol:
                return version
        return 'original' if model == 'HD2_AmpNAMLite' and isinstance(slot, int) else None

    def status(self):
        state = self.session.state or {}
        block = self._selected()
        firmware = self._firmware()
        if self.backend._listen_source is None:
            self.backend.status()
        selected_slot = block.get('slot') if block else None
        selected_model = block.get('model') if block else ''
        replace = []
        if self._pending:
            if self._pending[0] == 'preview' and 128 in self.names:
                replace = [[128, self.names[128]]]
            elif not self._free_slots():
                replace = [[slot, name, []] for slot, name in sorted(self.names.items()) if slot < 128]
        elif 128 in self.names and not str(self.names[128]).startswith(PREVIEW_PREFIX):
            # The preview slot is only offered as a warning when a preview is the attempted action.
            pass
        trial = ({'name': self._preview.get('name', '')} if self._preview else None)
        return {
            'navigation': True, 'can_install': self._can_put(), 'can_audition': self._can_audition(),
            'busy': self._busy, 'trial': trial, 'replace': replace,
            'can_train': True, 'can_optimize': True, 'levelPage': self.page == 'level', 'text': self._error,
            'light': self.backend._light, 'optimize': self.backend._optimize,
            'listen': self.backend._listening, 'listen_source': self.backend._listen_source or '',
            'tools': self.backend.tools_view(),
            'nam_load': firmware.nam_load, 'pedal_load': firmware.pedal_load,
            'lite16_load': firmware.lite16_load, 'lite14_load': firmware.lite14_load,
            'pedal_block': firmware.pedal, 'lite16_block': firmware.lite16,
            'lite14_block': firmware.lite14,
            'block_model': selected_model, 'block_slot': selected_slot,
            'level': (self.session.levels.view() if getattr(self.session, 'levels', None) is not None else None),
        }

    # ---- helper access to the library's payloads ---------------------------------------------
    def _free_slots(self):
        return [slot for slot in range(1, 128) if slot not in self.names]

    def _slot_name(self, identity, key=None):
        entries = self.library.entries()
        entry = entries.get(identity)
        if entry is None:
            raise SlotError('That capture is not in the NAM library.')
        if key is not None and key != 'original':
            return nam_library.slot_names(entries).get(identity, entry.get('name') or 'Capture')
        return nam_library.slot_names(entries).get(identity) or entry.get('irName') or str(entry.get('name') or 'Capture')

    def _payload(self, identity, key=None):
        """(wav path, content id, upload name) for an original or a kept version."""
        entries = self.library.entries()
        entry = entries.get(identity)
        if entry is None:
            raise SlotError('That capture is not in the NAM library.')
        if key in (None, '', 'original'):
            wav = self.backend.payload_wav(identity)
            found = floor_inventory.inspect_payload(wav.read_bytes())
            return wav, found['contentId'], self._slot_name(identity)
        if key not in nam_library.VERSIONS:
            raise SlotError('Unknown capture version.')
        source = self.library.version_path(identity, key)
        if not source.is_file():
            raise SlotError('That version has not been made yet.')
        if source.suffix.lower() == '.wav':
            wav = source
        else:
            cache = self.backend.cache
            cache.mkdir(parents=True, exist_ok=True)
            target = cache / f'{identity}.{key}.wav'
            if not target.is_file():
                made = nam_convert.convert_batch([str(source)], self.backend.tmp, self.backend.converter)[0]
                target.write_bytes(made.read_bytes())
            wav = target
        found = floor_inventory.inspect_payload(wav.read_bytes())
        try:
            self.library.register_version_payload(identity, key, wav)
        except (OSError, ValueError, KeyError) as error:
            # The upload can still go ahead; the slot/version mapping simply will not be implied by content.
            self.session.trace(f'floor live: version payload register: {error}')
        name = self._slot_name(identity, key)
        if key == 'pedal':
            name = nam_convert.keep_end(nam_convert.ascii_name(name), 31)
        return wav, found['contentId'], name

    # ---- upload / preview / clear -------------------------------------------------------------
    def _upload(self, slot, identity, key=None):
        wav, content, name = self._payload(identity, key)
        samples = ir_wav.samples_from_wav(wav.read_bytes())
        self.editor.upload_ir(slot - 1, name, samples)
        self.names[slot] = name
        self.content[slot] = content
        return name

    def _set_block_slot(self, block, slot, symbol=None):
        return self.session._live_put_capture(block, slot, symbol)

    def _do_load(self, identity, slot=None):
        block = self._selected()
        if block is None:
            return [{'type': 'notice', 'text': 'Select a NAM block in the chain first.'}]
        if slot is None:
            free = self._free_slots()
            if not free:
                self._pending = ('load', identity)
                return self._session_status()
        slot = slot or self._free_slots()[0]
        self._busy = True
        try:
            self._upload(slot, identity)
            result = self.session._live_put_capture(block, slot, 'HD2_AmpNAMLite')
        except Exception as error:
            self._error = str(error)
            return [{'type': 'notice', 'text': str(error)}]
        finally:
            self._busy = False
        self._pending = None
        self.sync()
        self.apply_state()
        return result + self._state_message() + self.backend.messages() + self._session_status()

    def _do_use(self, identity):
        block = self._selected()
        if block is None:
            return [{'type': 'notice', 'text': 'Select a NAM block in the chain first.'}]
        entry = self.library.entries().get(identity) or {}
        slots = entry.get('irSlots') or []
        if not slots:
            return [{'type': 'notice', 'text': 'That capture is not on the Floor yet; put it there first.'}]
        result = self.session._live_put_capture(block, slots[0], 'HD2_AmpNAMLite')
        self.apply_state()
        return result + self._state_message() + self._session_status()

    def _do_pick(self, identity):
        block = self._selected()
        if block is None or not self._can_audition():
            return [{'type': 'notice', 'text': 'Select a NAM block in the chain first.'}]
        if 128 in self.names and not str(self.names[128]).startswith(PREVIEW_PREFIX):
            self._pending = ('preview', identity)
            return self._session_status()
        self._busy = True
        try:
            if self._preview:
                self.end_preview()
            if 128 in self.names:
                # A preview we left behind in an earlier run: it is ours, so replace it without asking again.
                self.editor.clear_ir(127)
                self.names.pop(128, None)
                self.content.pop(128, None)
            original = block.get('slot')
            name = _preview_name(self._slot_name(identity))
            wav, content, _ = self._payload(identity)
            samples = ir_wav.samples_from_wav(wav.read_bytes())
            self.editor.upload_ir(127, name, samples)
            self.names[128] = name
            self.content[128] = content
            result = self._set_block_slot(block, 128)
            self._preview = {'dsp': block['dsp'], 'id': block['id'], 'slot': original, 'name': name}
        except Exception as error:
            self._error = str(error)
            return [{'type': 'notice', 'text': str(error)}]
        finally:
            self._busy = False
        self._pending = None
        self.sync()
        self.apply_state()
        return result + self._state_message() + self._session_status()

    def end_preview(self):
        """Restore the block and release slot 128; return the messages for the page."""
        preview, self._preview = self._preview, None
        if not preview:
            return []
        messages = []
        state = self.session.state or {}
        block = next((item for item in state.get('blocks', [])
                      if item.get('dsp') == preview.get('dsp') and item.get('id') == preview.get('id')), None)
        if block is not None and isinstance(preview.get('slot'), int):
            try:
                messages += self.session._live_put_capture(block, preview['slot'])
            except Exception as error:
                messages.append({'type': 'notice', 'text': f'Could not put the block back: {error}'})
        try:
            if self.names.get(128) == preview.get('name'):
                self.editor.clear_ir(127)
                self.names.pop(128, None)
                self.content.pop(128, None)
        except Exception as error:
            messages.append({'type': 'notice', 'text': f'Could not clear preview slot 128: {error}'})
        self.sync()
        self.apply_state()
        return messages

    def _do_clear(self, slots):
        state = self.session.state or {}
        used = {item.get('slot') for item in state.get('blocks', []) if isinstance(item.get('slot'), int)}
        bad = [slot for slot in slots if slot in used]
        if bad:
            return [{'type': 'notice', 'text': f'Slot {bad[0]} is used by the loaded preset and cannot be cleared.'}]
        self._busy = True
        try:
            for slot in slots:
                if not isinstance(slot, int) or not 1 <= slot <= 128 or slot not in self.names:
                    continue
                if slot == 128 and self._preview:
                    continue
                self.editor.clear_ir(slot - 1)
                self.names.pop(slot, None)
                self.content.pop(slot, None)
        except Exception as error:
            self._error = str(error)
            return [{'type': 'notice', 'text': str(error)}]
        finally:
            self._busy = False
        self.sync()
        self.apply_state()
        return self.session._messages() + self.backend.messages()

    def _session_status(self, page=None):
        data = self.status()
        if page is not None:
            data['levelPage'] = page == 'level'
        return [{'type': 'session', 'kind': 'status', 'data': data}]

    # ---- the page's actions -------------------------------------------------------------------
    def handle_levels(self, value):
        if not isinstance(value, dict):
            return [{'type': 'notice', 'text': 'Invalid library action.'}]
        doing, arg, key = value.get('do'), value.get('arg'), value.get('key')
        if doing == 'open':
            self.page = value.get('page') or ''
            if value.get('page') == 'library':
                if not self.synced:
                    self.sync()
                    self.apply_state()
                self.backend.prime_async()
                return self._state_message() + self._session_status(value.get('page')) + self.backend.messages()
            return self._session_status(value.get('page'))
        if doing == 'close':
            self.page = ''
            levels = getattr(self.session, 'levels', None)
            if levels is not None:
                levels.close()
            messages = self.end_preview()
            return messages + self._state_message() + [{'type': 'session', 'kind': 'closed', 'data': {}}]
        if doing == 'end':
            return self.end_preview() + self._state_message() + self._session_status()
        if doing == 'load':
            return self._do_load(arg)
        if doing == 'use':
            return self._do_use(arg)
        if doing == 'pick':
            return self._do_pick(arg)
        if doing == 'replace':
            if not isinstance(arg, int) or not 1 <= arg <= 128:
                return [{'type': 'notice', 'text': 'Unknown slot.'}]
            pending = self._pending
            self._pending = None
            if not pending:
                return self._session_status()
            what, identity, *rest = pending
            if what == 'preview':
                if 128 in self.names:
                    try:
                        self.editor.clear_ir(127)
                    except Exception as error:
                        return [{'type': 'notice', 'text': str(error)}]
                    self.names.pop(128, None)
                return self._do_pick(identity)
            if what == 'load':
                self._busy = True
                try:
                    if arg in self.names:
                        self.editor.clear_ir(arg - 1)
                        self.names.pop(arg, None)
                        self.content.pop(arg, None)
                    self._upload(arg, identity)
                    block = self._selected()
                    if block is None:
                        return [{'type': 'notice', 'text': 'Select a NAM block in the chain first.'}]
                    result = self.session._live_put_capture(block, arg, 'HD2_AmpNAMLite')
                except Exception as error:
                    self._error = str(error)
                    return [{'type': 'notice', 'text': str(error)}]
                finally:
                    self._busy = False
                self.sync()
                self.apply_state()
                return result + self._state_message() + self.backend.messages() + self._session_status()
            if what == 'version':
                if arg in self.names:
                    try:
                        self.editor.clear_ir(arg - 1)
                    except Exception as error:
                        return [{'type': 'notice', 'text': str(error)}]
                    self.names.pop(arg, None)
                    self.content.pop(arg, None)
                return self._use_version(identity, rest[0])
            return self._session_status()
        if doing == 'versionDefault':
            try:
                self.library.set_default(arg, key)
            except (OSError, ValueError, KeyError) as error:
                return [{'type': 'notice', 'text': str(error)}]
            return self.backend.messages() + self._session_status()
        if doing == 'versionRemove':
            messages = self.backend.remove_version(arg, key)
            return messages + self._state_message() + self._session_status()
        if doing == 'useVersion':
            return self._use_version(arg, key)
        if doing == 'floorRemove':
            return self._floor_remove_version(arg, key)
        if doing == 'optimize':
            return self.backend.start_optimize(arg, key) + self._session_status()
        if doing == 'light':
            return self.backend.light_command(arg, key) + self._session_status()
        if doing == 'optimizeCancel':
            return self.backend.cancel_optimize() + self._session_status()
        if doing == 'lightCancel':
            return self.backend.cancel_light() + self._session_status()
        if doing == 'toolsDownload':
            return self.backend.tools_download() + self._session_status()
        if doing == 'toolsCancel':
            return self.backend.tools_cancel() + self._session_status()
        if doing == 'toolsRemove':
            return self.backend.tools_remove() + self._session_status()
        if doing == 'toolsDismiss':
            return self.backend.tools_dismiss() + self._session_status()
        if doing == 'listen':
            return self.backend.start_listen(arg, key) + self._session_status()
        if doing == 'listenStop':
            return self.backend.stop_listen() + self._session_status()
        if doing == 'levelScan' or doing == 'levelApply' or doing == 'levelUndo' or doing == 'levelGuitar' \
                or doing == 'levelGuitarRemove' or doing == 'levelCancel':
            return self.session._level_action(doing, arg)
        return [{'type': 'notice', 'text': 'That library action is not available.'}]

    def _use_version(self, identity, key):
        block = self._selected()
        if block is None:
            return [{'type': 'notice', 'text': 'Select a NAM block in the chain first.'}]
        if key not in VERSION_MODELS and key != 'original':
            return [{'type': 'notice', 'text': 'Unknown capture version.'}]
        try:
            entry = self.library.entries().get(identity) or {}
            slots = (entry.get('irSlots') if key == 'original' else (entry.get('versionSlots') or {}).get(key)) or []
            if not slots:
                # Put the version on the Floor at the lowest free slot, exactly as the original is installed.
                free = self._free_slots()
                if not free:
                    self._pending = ('version', identity, key)
                    return self._session_status()
                slot = free[0]
                self._busy = True
                try:
                    self._upload(slot, identity, None if key == 'original' else key)
                finally:
                    self._busy = False
                slots = [slot]
            symbol = 'HD2_AmpNAMLite' if key == 'original' else VERSION_MODELS[key]
            result = self.session._live_put_capture(block, slots[0], symbol)
        except Exception as error:
            self._error = str(error)
            return [{'type': 'notice', 'text': str(error)}]
        self.sync()
        self.apply_state()
        return result + self._state_message() + self.backend.messages() + self._session_status()

    def _floor_remove_version(self, identity, key):
        entry = self.library.entries().get(identity) or {}
        slots = (entry.get('irSlots') or []) if key == 'original' \
            else ((entry.get('versionSlots') or {}).get(key) or [])
        if not slots:
            return [{'type': 'notice', 'text': 'That version is not on the Floor.'}]
        state = self.session.state or {}
        used = {item.get('slot') for item in state.get('blocks', []) if isinstance(item.get('slot'), int)}
        if used.intersection(slots):
            return [{'type': 'notice', 'text': 'The loaded preset still uses that version.'}]
        messages = self._do_clear(slots)
        return messages

    # ---- other page actions the workbench sends ----------------------------------------------
    def handle_library(self, value):
        if isinstance(value, dict) and value.get('do') in ('versionDefault', 'versionRemove'):
            return self.handle_levels(value)
        return self.backend.handle_library(value)

    def handle_prefs(self, value):
        if not isinstance(value, dict):
            return []
        # The page sends its Levels choices; keep them in a small JSON next to the library (never touch the Floor).
        levels = value.get('levels')
        if not isinstance(levels, dict):
            return []
        try:
            data = dict(levels)
            self.prefs = {'levels': data}
            target = self.library.folder.parent / 'workbench-prefs.json'
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(self.prefs, ensure_ascii=False), encoding='utf-8')
        except OSError:
            pass
        return []

    def prefs_message(self):
        return {'type': 'prefs', 'prefs': copy.deepcopy(self.prefs)}
