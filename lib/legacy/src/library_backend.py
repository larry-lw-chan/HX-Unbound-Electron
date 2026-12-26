"""The Electron sessions' persistent NAM library and its local jobs.

The old HX Edit page kept this collection in the launcher process.  The Electron app owns it in Python now: one
``nam_library.Library`` on disk, conversions for the slot inventory, the multi-version optimizer, the optional
training tools and the TONE3000 selection flow.  Session code calls this class; the page's messages are ordinary
``library`` messages plus the session's poll queue.
"""
from __future__ import annotations

import base64
import copy
import json
import os
import shutil
import threading
import time
import webbrowser
import wave
from pathlib import Path
from urllib.parse import urlsplit

import floor_inventory
import nam_convert
import nam_library
import nam_light
import nam_optimize
import nam_tools
import tone_session
import workbench

HERE = Path(__file__).resolve().parent


def converter_path() -> Path:
    """The bundled A2 Lite converter in both layouts (root lib/nam in a checkout, lib/nam in the bundle)."""
    candidates = (HERE.parent / 'lib' / 'nam' / 'nam2ir.py',
                  HERE.parents[2] / 'lib' / 'nam' / 'nam2ir.py')
    return next((candidate for candidate in candidates if candidate.is_file()), candidates[1])


def notice(text: str) -> dict:
    return {'type': 'notice', 'text': str(text)}


class LibraryBackend:
    """Persistent captures, version jobs and the optional training tools for one backend process."""

    def __init__(self, library=None, *, converter=None, emit=None, workspace=None, open_url=None):
        self.library = library if library is not None else nam_library.Library()
        self.converter = Path(converter) if converter is not None else converter_path()
        self.build = Path(workspace) if workspace is not None else self.library.folder.parent / 'workbench'
        self.cache = self.build / 'payloads'
        self.tmp = self.build / 'tmp'
        self._lock = threading.RLock()
        self._emit = emit or (lambda *messages: None)
        self._open_url = open_url or webbrowser.open
        self._prime = None                 # floor_inventory.prime_library's result
        self._prime_started = False
        self._prime_thread = None
        self._conversions = {}
        self._converted = set()
        self._quick_indexed = set()
        # Jobs are small state dicts the page polls through its session status.
        self._tools = None
        self._tools_job = None
        self._tools_ask = None
        self._optimize = None
        self._light = None
        self._pending_job = None
        self._listen = None
        self._listen_source = None
        self._listening = None
        self._listen_job = None
        self._listen_renders = None
        self._listen_cache = None
        self._player = None
        self.tone = tone_session.ToneSession(self.library, self.converter, self.build / 'tone')
        self.on_tone_done = None
        self.on_primed = None
        self.on_status = None

    def _status_changed(self):
        callback = self.on_status
        if callback is not None:
            try:
                callback()
            except Exception:
                pass

    # ---- messages and the page ----------------------------------------------------------------
    def library_view(self):
        return workbench.library_view(self.library, workbench.library_problem(self.library, self._prime))

    def messages(self):
        return [{'type': 'library', 'library': self.library_view()}]

    def emit(self, *messages):
        self._emit(*messages)

    def _say(self, text):
        self.emit(notice(text))

    # ---- index / conversion -------------------------------------------------------------------
    def prime_async(self):
        with self._lock:
            if self._prime_started:
                return
            self._prime_started = True
            self._prime_thread = threading.Thread(target=self._prime_work, daemon=True)
        self._prime_thread.start()

    def prime(self, wait=False, timeout=120):
        self.prime_async()
        if wait and self._prime_thread is not None:
            self._prime_thread.join(timeout)
        return self._prime

    def _prime_work(self):
        try:
            self.build.mkdir(parents=True, exist_ok=True)
            self.tmp.mkdir(parents=True, exist_ok=True)
            result = floor_inventory.prime_library(self.library, self.converter, self.tmp, timeout=120)
        except Exception as error:                       # a bad library must never stop the Workbench
            result = {'indexed': 0, 'unsupported': [{'reason': str(error)}], 'timedOut': False}
        with self._lock:
            self._prime = result
        callback = self.on_primed
        if callback is not None:
            try:
                callback()
            except Exception:
                pass
        self.emit(*self.messages())

    def quick_index(self):
        """Index kept WAV captures without converting them: their content id is the WAV's own."""
        for identity, entry in list(self.library.entries().items()):
            if identity in self._quick_indexed:
                continue
            self._quick_indexed.add(identity)
            if entry.get('format') == '.wav':
                try:
                    source, _extension = self.library._source(identity, entry)
                    self.library.register_payload(identity, source)
                except (OSError, ValueError, KeyError):
                    pass

    def payload_wav(self, identity):
        """A converted 48 kHz WAV for one capture (cached), and register its content id for slot matching."""
        target = self.cache / f'{identity}.wav'
        if target.is_file():
            return target
        with self._lock:
            if target.is_file():
                return target
            entry = self.library.entries().get(identity)
            if entry is None:
                raise KeyError(identity)
            source, extension = self.library._source(identity, entry)
            self.cache.mkdir(parents=True, exist_ok=True)
            self.tmp.mkdir(parents=True, exist_ok=True)
            if extension == '.wav':
                temporary = target.with_name(target.name + '.part')
                shutil.copyfile(source, temporary)
                temporary.replace(target)
            else:
                made = nam_convert.convert_batch([str(source)], self.tmp, self.converter)[0]
                temporary = target.with_name(target.name + '.part')
                shutil.copyfile(made, temporary)
                temporary.replace(target)
            try:
                self.library.register_payload(identity, target)
            except ValueError:
                # A capture with no A2 Lite model can still be listed; it just cannot match a slot/upload yet.
                pass
        return target

    def _convert_async(self, identity):
        with self._lock:
            if identity in self._converted or identity in self._conversions:
                return
            self._conversions[identity] = True

        def work():
            try:
                self.payload_wav(identity)
                with self._lock:
                    self._converted.add(identity)
                callback = self.on_primed
                if callback is not None:
                    try:
                        callback()
                    except Exception:
                        pass
            except Exception as error:
                self.emit(notice(f'{identity[:8]}… could not be converted for the Floor: {error}'))
            finally:
                with self._lock:
                    self._conversions.pop(identity, None)
                self.emit(*self.messages())

        threading.Thread(target=work, daemon=True).start()

    def _entries(self):
        try:
            return self.library.entries()
        except Exception:
            return {}

    # ---- library edits and files --------------------------------------------------------------
    def handle_library(self, value):
        """The page's ``library`` {do, id, value}: metadata/picture/removal of a local capture."""
        if not isinstance(value, dict):
            return [notice('Invalid library request.')]
        doing, identity, choice = value.get('do'), value.get('id'), value.get('value')
        if doing == 'openSource':
            source = str((self._entries().get(identity) or {}).get('source') or '')
            parts = urlsplit(source)
            if parts.scheme == 'https' and parts.netloc in ('tone3000.com', 'www.tone3000.com'):
                threading.Thread(target=self._open_url, args=(source,), daemon=True).start()
                return [notice('Opened the capture’s source page.')]
            return [notice('This capture has no web source page.')]
        checked = workbench.checked_library(value, self.library.entries())
        if checked is None:
            return [notice('That library change is not available.')]
        action, ident, option = checked
        if action == 'iconDelete':
            try:
                self.library.remove_picture(option)
            except (OSError, ValueError) as error:
                return [notice(str(error))]
            return self.messages()
        try:
            if action == 'remove':
                self.library.remove(ident)
            elif action == 'gear':
                self.library.update(ident, gear=option)
            elif action == 'instrument':
                self.library.set_instrument(ident, option)
            elif action == 'icon':
                self.library.set_icon(ident, option)
            else:
                return [notice('That library change is not available.')]
        except (OSError, KeyError, ValueError) as error:
            return [notice(str(error))]
        return self.messages()

    def handle_picture(self, value):
        """An uploaded picture for a library capture (the Electron dialog already shrank it to a PNG)."""
        if not isinstance(value, dict) or not isinstance(value.get('id'), str):
            return [notice('That capture was not found for this picture.')]
        try:
            data = base64.b64decode(value.get('data', ''), validate=True)
        except (ValueError, TypeError):
            return [notice('Invalid image.')]
        try:
            ident = self.library.add_picture(data)
            self.library.set_icon(value['id'], ident)
        except (OSError, ValueError, KeyError) as error:
            return [notice(str(error))]
        return self.messages()

    def import_nam(self, data, filename):
        """Keep one .nam file; its A2 Lite conversion is indexed in the background."""
        name = Path(str(filename or 'capture.nam')).name
        if not name.lower().endswith('.nam') or not data:
            return [notice('Choose a valid .nam file.')]
        try:
            nam_library.check_nam(data)
        except ValueError as error:
            return [notice(f'NAM file refused: {error}')]
        try:
            identity, new = self.library.add_data(data, name, source='file')
        except (OSError, ValueError) as error:
            return [notice(str(error))]
        self._convert_async(identity)
        word = 'added to' if new else 'already in'
        return self.messages() + [notice(
            f'{name} was {word} the NAM library.'
            + (' Its Floor profile is being converted.' if new else ''))]

    def import_picture(self, value):
        return self.handle_picture(value)

    def export_nam(self, identity):
        entries = self._entries()
        entry = entries.get(identity)
        if entry is None:
            return None
        source, extension = self.library._source(identity, entry)
        name = str(entry.get('name') or 'capture').replace('/', '_').replace('\\', '_')[:80]
        return name + extension, source.read_bytes()

    def clear_work_files(self):
        """Remove the cache and temporary conversion folders; the library itself is untouched."""
        for folder in (self.cache, self.tmp):
            shutil.rmtree(folder, ignore_errors=True)

    # ---- versions and local jobs -------------------------------------------------------------
    def version_path(self, identity, key):
        return self.library.version_path(identity, key)

    def set_default_version(self, identity, key):
        self.library.set_default(identity, key)
        return self.messages()

    def remove_version(self, identity, key):
        try:
            self.library.remove_version(identity, key)
        except (OSError, ValueError, KeyError) as error:
            return [notice(str(error))]
        return self.messages()

    def tools_view(self):
        try:
            view = nam_tools.view(self.converter)
        except OSError:
            view = {'ready': False, 'scripts': False, 'python': 'missing', 'removable': False}
        view = dict(view)
        if self._tools_ask:
            view['ask'] = dict(self._tools_ask)
        return view

    def tools_download(self):
        if self._tools_job is not None and self._tools_job.get('running'):
            return []
        if not self.converter.is_file():
            return [notice('The bundled NAM converter is missing; the training tools cannot be installed.')]
        self._tools_ask = None
        self._tools = {'running': True, 'step': 0, 'steps': 0, 'text': 'Starting the download'}
        self._tools_job = dict(self._tools)

        def event(state):
            state = dict(state)
            state['running'] = not state.get('done') and not state.get('error')
            self._tools = state
            self._status_changed()
            if not state.get('running'):
                self._tools_job = dict(state)
                self._tools = dict(state)
                self.emit(self.messages())
                job, self._pending_job = self._pending_job, None
                if job and not state.get('error'):
                    self._start_job(*job)
            else:
                self._tools_job = dict(state)

        try:
            job = nam_tools.ToolsJob(self.converter, event)
        except (OSError, ValueError, RuntimeError) as error:
            self._tools = {'error': str(error), 'running': False}
            return [notice(str(error))]
        self._tools_job = {'running': True}
        self._tools_job_handle = job
        return []

    def tools_cancel(self):
        job = getattr(self, '_tools_job_handle', None)
        if job is not None:
            job.cancel()
        return []

    def tools_remove(self):
        try:
            nam_tools.remove()
        except OSError as error:
            return [notice(str(error))]
        self._tools = None
        self._tools_job = None
        self._tools_job_handle = None
        return self.messages()

    def tools_dismiss(self):
        self._tools_ask = None
        return []

    def _need_tools(self, doing):
        """Remember what to retry after the training-tools download has been accepted."""
        n = int(time.time())
        self._tools_ask = {'n': n, 'do': doing}
        self._pending_job = (doing,)
        return []

    def _start_job(self, doing, *args):
        """Start a job after its training tools are present. ``doing`` is 'optimize', 'light' or 'listen'."""
        return {'optimize': self._start_optimize, 'light': self._start_light,
                'listen': self.start_listen}[doing](*args)

    def start_optimize(self, identity, key):
        entries = self._entries()
        row = entries.get(identity)
        if row is None:
            return [notice('That capture is not in the NAM library.')]
        if key not in ('pedal', 'light16', 'light14'):
            return [notice('Unknown lighter version.')]
        if key == 'pedal' and (row.get('gear') or '').lower() != 'pedal':
            return [notice('The Pedal version is for pedal captures only.')]
        if not row.get('canTrain', True):
            return [notice('This capture has no original .nam file to train from.')]
        if not nam_tools.view(self.converter).get('ready'):
            self._need_tools('optimize')
            self._pending_job = ('optimize', identity, key)
            return [notice('Training tools are needed first. Download them to continue.')]
        return self._start_optimize(identity, key)

    def light_command(self, identity, spec):
        """The older trainer: spec is 'LAYERS:QUALITY' (e.g. 16:quick)."""
        layers, _, quality = str(spec).partition(':')
        if layers not in ('23', '20', '16', '14') or quality not in nam_light.STEPS:
            return [notice('Choose a layer count and a training length.')]
        rows = self._entries()
        if identity not in rows:
            return [notice('That capture is not in the NAM library.')]
        if not rows[identity].get('canTrain', True):
            return [notice('This capture has no original .nam file to train from.')]
        if not nam_tools.view(self.converter).get('ready'):
            self._need_tools('light')
            self._pending_job = ('light', identity, spec)
            return [notice('Training tools are needed first. Download them to continue.')]
        return self._start_light(identity, spec)

    def _start_optimize(self, identity, key):
        entry = self._entries().get(identity)
        if entry is None:
            return [notice('That capture is not in the NAM library.')]
        try:
            capture = self.library.original_path(identity, entry)
            if capture is None:
                return [notice('This capture has no original .nam file to train from.')]
            output = self.build / f'{identity}.{key}.part'
            output.parent.mkdir(parents=True, exist_ok=True)
            if key == 'pedal':
                refine = nam_optimize.fitter_path(self.converter)
                job = nam_optimize.OptimizeJob(refine, capture, output, self._optimize_event(identity, key))
            else:
                layers = nam_optimize.LAYER_VERSIONS[key][0]
                refine = nam_optimize.light_trainer(self.converter)
                job = nam_light.LightJob(refine, capture, output, layers, nam_light.STEPS['standard'],
                                         self._optimize_event(identity, key))
            self._optimize = {'id': identity, 'key': key, 'running': True, 'step': 0, 'steps': job.steps}
            self._optimize_handle = job
            self._light = None
        except (OSError, ValueError, RuntimeError) as error:
            self._optimize = {'id': identity, 'key': key, 'error': str(error), 'running': False}
            self._optimize_handle = None
            return [notice(str(error))]
        return []

    def _optimize_event(self, identity, key):
        def event(state):
            state = dict(state)
            state.update(id=identity, key=key)
            running = not state.get('done') and not state.get('error')
            state['running'] = running
            self._optimize = state
            self._status_changed()
            if state.get('done'):
                made = self.build / f'{identity}.{key}.part'
                try:
                    self.library.add_version(identity, key, made, error=state.get('esr'),
                                             converter=nam_optimize.converter_id(
                                                 nam_optimize.fitter_path(self.converter)))
                    made.unlink(missing_ok=True)
                    self._optimize = {**state, 'running': False, 'done': True}
                    self.emit(*self.messages())
                except (OSError, ValueError, KeyError) as error:
                    self._optimize = {**state, 'running': False, 'error': str(error)}
                    self.emit(notice(f'Could not keep the {key} version: {error}'))
            elif state.get('error'):
                try:
                    (self.build / f'{identity}.{key}.part').unlink(missing_ok=True)
                except OSError:
                    pass
        return event

    def _start_light(self, identity, spec):
        layers, _, quality = str(spec).partition(':')
        entry = self._entries().get(identity)
        if entry is None:
            return [notice('That capture is not in the NAM library.')]
        try:
            capture = self.library.original_path(identity, entry)
            if capture is None:
                return [notice('This capture has no original .nam file to train from.')]
            output = self.build / f'{identity}.light{layers}.part'
            refine = nam_optimize.light_trainer(self.converter)
            job = nam_light.LightJob(refine, capture, output, int(layers), nam_light.STEPS[quality],
                                     self._light_event(identity, layers))
            self._light = {'id': identity, 'key': 'light' + layers, 'running': True, 'step': 0,
                           'steps': job.steps, 'layers': int(layers), 'quality': quality}
            self._light_handle = job
        except (OSError, ValueError, RuntimeError) as error:
            self._light = {'id': identity, 'error': str(error), 'running': False}
            self._light_handle = None
            return [notice(str(error))]
        return []

    def _light_event(self, identity, layers):
        def event(state):
            state = dict(state)
            state.update(id=identity)
            state['running'] = not state.get('done') and not state.get('error')
            self._light = state
            self._status_changed()
            if state.get('done'):
                key = 'light16' if str(layers) == '16' else 'light14' if str(layers) == '14' else None
                made = self.build / f'{identity}.light{layers}.part'
                if key is None:
                    try:
                        made.unlink(missing_ok=True)
                    except OSError:
                        pass
                    self.emit(notice('That layer count has no Floor block; the trained file was not kept.'))
                    return
                try:
                    self.library.add_version(identity, key, made, error=state.get('after'),
                                             converter=nam_optimize.converter_id(
                                                 nam_optimize.light_trainer(self.converter)))
                    made.unlink(missing_ok=True)
                    self.emit(*self.messages())
                except (OSError, ValueError, KeyError) as error:
                    self._light = {**state, 'error': str(error), 'running': False}
                    self.emit(notice(f'Could not keep the lighter version: {error}'))
            elif state.get('error'):
                try:
                    (self.build / f'{identity}.light{layers}.part').unlink(missing_ok=True)
                except OSError:
                    pass
        return event

    def cancel_optimize(self):
        job = getattr(self, '_optimize_handle', None)
        if job is not None:
            job.cancel()
        return []

    def cancel_light(self):
        job = getattr(self, '_light_handle', None)
        if job is not None:
            job.cancel()
        return []

    # ---- A/B listening ------------------------------------------------------------------------
    def start_listen(self, identity, key):
        # Hear plays the original and the version on the PC, loudness-matched by the renderer.
        try:
            import nam_ab
            entry = self._entries().get(identity)
            if entry is None:
                return [notice('That capture is not in the NAM library.')]
            source = nam_ab.pick_source()
            if source is None:
                return [notice('Record your guitar in Levels first; Hear uses that recording.')]
            self._listen_source = source.get('name', '')
            capture = self.library.original_path(identity, entry)
            version = self.library.version_path(identity, key)
            if capture is None or not version.is_file():
                return [notice('This version or its original .nam is not on this PC.')]
            if not nam_tools.view(self.converter).get('ready'):
                self._need_tools('listen')
                self._pending_job = ('listen', identity, key)
                return [notice('Training tools are needed for Hear. Download them to continue.')]
            fitter = nam_optimize.fitter_path(self.converter)
            renders = nam_ab.Renders(self.build / 'ab-renders')
            spec = {'fitter': str(fitter), 'capture': str(capture), 'version': str(version),
                    'source': str(source['path']), 'start': source.get('start'),
                    'seconds': source.get('seconds'), 'peak': source.get('peak'), 'out': ''}
            cache = nam_ab.cache_key(source, capture, version)
            found = renders.lookup(cache)
            if found:
                self._play_pair(identity, key, renders, cache)
                return []
            job = nam_ab.RenderJob(renders, cache, spec, self._listen_event(identity, key, renders, cache))
            self._listening = {'id': identity, 'key': key, 'running': True,
                               'source': source.get('name', '')}
            self._listen_renders = renders
            self._listen_cache = cache
            self._listen_job = job
            self._listen_source = source.get('name', '')
        except (OSError, ValueError, RuntimeError) as error:
            self._listening = {'id': identity, 'key': key, 'error': str(error), 'running': False}
            return [notice(str(error))]
        return []

    @staticmethod
    def _wav_seconds(path):
        try:
            with wave.open(str(path), 'rb') as wav:
                if wav.getframerate() > 0:
                    return wav.getnframes() / wav.getframerate()
        except (OSError, wave.Error):
            pass
        return 2.0

    def _play_pair(self, identity, key, renders, cache):
        """Play both matched WAVs in order, updating the page's Hear button as the active side changes."""
        try:
            import nam_ab
        except (ImportError, OSError) as error:
            self._listening = {'id': identity, 'key': key, 'error': str(error), 'running': False}
            return
        stop = getattr(self, '_listen_stop', None)
        if stop is not None:
            stop.set()
        stop = threading.Event()
        self._listen_stop = stop

        def work():
            player = self._player if self._player is not None else nam_ab.Player()
            self._player = player
            try:
                for which in ('original', 'pedal'):
                    if stop.is_set():
                        break
                    path = renders.path(cache, which)
                    self._listening = {'id': identity, 'key': key, 'running': False, 'which': which,
                                       'playing': which, 'source': self._listen_source}
                    self.emit(*self.messages())
                    player.play(path)
                    stop.wait(self._wav_seconds(path) + 0.25)
            except (OSError, RuntimeError) as error:
                self._listening = {'id': identity, 'key': key, 'error': str(error), 'running': False}
                self.emit(*self.messages())
            finally:
                player.stop()
                if not stop.is_set():
                    self._listening = None
                    self.emit(*self.messages())

        self._listen_job = threading.Thread(target=work, daemon=True)
        self._listen_job.start()

    def _listen_event(self, identity, key, renders, cache):
        def event(state):
            state = dict(state)
            if state.get('done'):
                self._listen_job = None
                self._play_pair(identity, key, renders, cache)
                self.emit(notice('Hear: the matched original and version are ready.'), *self.messages())
            else:
                self._listening = {'id': identity, 'key': key, 'running': False,
                                   'error': state.get('error') or 'The render failed.'}
            self._status_changed()
        return event

    def stop_listen(self):
        stop = getattr(self, '_listen_stop', None)
        if stop is not None:
            stop.set()
        try:
            import nam_ab
            if self._player is not None:
                self._player.stop()
            else:
                nam_ab.Player().stop()
        except (OSError, RuntimeError):
            pass
        self._listening = None
        self.emit(*self.messages())
        return []

    # ---- status for the workbench page --------------------------------------------------------
    def tone_choose(self):
        """Start TONE3000's select-tone flow in the system browser; report through `tone` messages."""
        if self.tone is None:
            return [notice('TONE3000 support is unavailable.')]
        if not self.tone.choose():
            status = self.tone.status
            return [notice(status.get('error') or 'TONE3000 could not be started.'), {'type': 'tone', 'tone': status}]
        threading.Thread(target=self._watch_tone, daemon=True).start()
        return [{'type': 'tone', 'tone': self.tone.status}]

    def _watch_tone(self):
        last = None
        while True:
            status = self.tone.status
            signature = (status.get('running'), status.get('done'), status.get('error'), status.get('identity'))
            if signature != last:
                last = signature
                self.emit({'type': 'tone', 'tone': status})
            if not status.get('running'):
                if status.get('done') and status.get('identity'):
                    callback = self.on_tone_done
                    if callback is not None:
                        try:
                            callback(status['identity'])
                        except Exception as error:
                            self.emit(notice(f'Could not add the TONE3000 capture to this session: {error}'))
                    self.emit(*self.messages())
                return
            time.sleep(0.25)

    def tone_cancel(self):
        if self.tone is not None:
            self.tone.cancel()
        return []

    def status(self):
        if self._listen_source is None:
            try:
                import nam_ab
                source = nam_ab.pick_source()
                self._listen_source = source.get('name', '') if source else ''
            except Exception:
                self._listen_source = ''
        return {
            'navigation': True, 'can_install': False, 'can_audition': False, 'busy': False,
            'trial': None, 'replace': [], 'can_train': True, 'can_optimize': True,
            'levelPage': False, 'text': '',
            'light': self._light, 'optimize': self._optimize,
            'listen': self._listening, 'listen_source': self._listen_source,
            'tools': self.tools_view(),
            'nam_load': 36.0, 'pedal_load': 7.5, 'lite16_load': 28.0, 'lite14_load': 25.75,
        }
